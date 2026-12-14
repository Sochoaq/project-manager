const pool = require('../config/db');

const VALID_STATUSES = new Set(['PLANNED', 'IN_PROGRESS', 'COMPLETED']);
const VALID_PRIORITIES = new Set(['LOW', 'MEDIUM', 'HIGH']);

const MAX_ID = 2147483647;

// target_date is returned as text so the time zone cannot shift the day
const PROJECT_COLUMNS = `
  id, title, description, status, priority, progress,
  to_char(target_date, 'YYYY-MM-DD') AS "targetDate",
  created_at AS "createdAt",
  updated_at AS "updatedAt"`;

const handle = (action) => async (req, res) => {
  try {
    return await action(req, res);
  } catch (error) {
    // Valid token, but its user no longer exists in the database
    if (error.code === '23503') {
      return res.status(401).json({ message: 'User no longer exists' });
    }
    console.error('Project error:', error.message);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

function parseId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 && id <= MAX_ID ? id : null;
}

// Returns null when empty and undefined when the date is invalid
function parseTargetDate(value) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) {
    return null;
  }
  const date = new Date(`${text}T00:00:00Z`);
  const isValid =
    /^\d{4}-\d{2}-\d{2}$/.test(text) &&
    !Number.isNaN(date.getTime()) &&
    date.toISOString().startsWith(text);
  return isValid ? text : undefined;
}

function clampProgress(value, fallback = 0) {
  if (value === undefined || value === null || value === '') {
    return fallback;
  }
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return fallback;
  }
  return Math.max(0, Math.min(100, Math.round(num)));
}

exports.getProjects = handle(async (req, res) => {
  const statusFilter = typeof req.query.status === 'string' ? req.query.status.toUpperCase() : '';

  const params = [req.user.id];
  let where = 'user_id = $1';
  if (VALID_STATUSES.has(statusFilter)) {
    params.push(statusFilter);
    where += ' AND status = $2';
  }

  const { rows } = await pool.query(
    `SELECT ${PROJECT_COLUMNS} FROM projects WHERE ${where} ORDER BY id`,
    params
  );
  return res.json(rows);
});

exports.getProjectStats = handle(async (req, res) => {
  const { rows } = await pool.query(
    `SELECT status, COUNT(*)::int AS count, SUM(progress)::int AS progress
     FROM projects WHERE user_id = $1 GROUP BY status`,
    [req.user.id]
  );

  const byStatus = { PLANNED: 0, IN_PROGRESS: 0, COMPLETED: 0 };
  let total = 0;
  let progressSum = 0;
  for (const row of rows) {
    byStatus[row.status] = row.count;
    total += row.count;
    progressSum += row.progress;
  }

  const averageProgress = total > 0 ? Math.round((progressSum / total) * 10) / 10 : 0;

  return res.json({ total, byStatus, averageProgress });
});

exports.createProject = handle(async (req, res) => {
  const { title, description, status, priority, progress, targetDate } = req.body || {};

  if (typeof title !== 'string' || title.trim() === '') {
    return res.status(400).json({ message: 'Project title is required' });
  }
  if (typeof description !== 'string' || description.trim() === '') {
    return res.status(400).json({ message: 'Project description is required' });
  }

  const normalizedStatus = typeof status === 'string' ? status.toUpperCase() : 'PLANNED';
  if (!VALID_STATUSES.has(normalizedStatus)) {
    return res.status(400).json({ message: 'Invalid status. Allowed: PLANNED, IN_PROGRESS, COMPLETED' });
  }

  const normalizedPriority = typeof priority === 'string' ? priority.toUpperCase() : 'MEDIUM';
  if (!VALID_PRIORITIES.has(normalizedPriority)) {
    return res.status(400).json({ message: 'Invalid priority. Allowed: LOW, MEDIUM, HIGH' });
  }

  const normalizedProgress = clampProgress(progress, normalizedStatus === 'COMPLETED' ? 100 : 0);

  const normalizedTargetDate = parseTargetDate(targetDate);
  if (normalizedTargetDate === undefined) {
    return res.status(400).json({ message: 'Invalid target date. Expected YYYY-MM-DD' });
  }

  const { rows } = await pool.query(
    `INSERT INTO projects (user_id, title, description, status, priority, progress, target_date)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING ${PROJECT_COLUMNS}`,
    [
      req.user.id,
      title.trim(),
      description.trim(),
      normalizedStatus,
      normalizedPriority,
      normalizedProgress,
      normalizedTargetDate,
    ]
  );
  return res.status(201).json(rows[0]);
});

exports.updateProject = handle(async (req, res) => {
  const id = parseId(req.params.id);
  if (id === null) {
    return res.status(404).json({ message: 'Project not found' });
  }

  const { title, description, status, priority, progress, targetDate } = req.body || {};
  const changes = {};

  if (title !== undefined) {
    if (typeof title !== 'string' || title.trim() === '') {
      return res.status(400).json({ message: 'Project title cannot be empty' });
    }
    changes.title = title.trim();
  }

  if (description !== undefined) {
    if (typeof description !== 'string' || description.trim() === '') {
      return res.status(400).json({ message: 'Project description cannot be empty' });
    }
    changes.description = description.trim();
  }

  if (status !== undefined) {
    const normalizedStatus = String(status).toUpperCase();
    if (!VALID_STATUSES.has(normalizedStatus)) {
      return res.status(400).json({ message: 'Invalid status. Allowed: PLANNED, IN_PROGRESS, COMPLETED' });
    }
    changes.status = normalizedStatus;
    if (normalizedStatus === 'COMPLETED' && progress === undefined) {
      changes.progress = 100;
    }
  }

  if (priority !== undefined) {
    const normalizedPriority = String(priority).toUpperCase();
    if (!VALID_PRIORITIES.has(normalizedPriority)) {
      return res.status(400).json({ message: 'Invalid priority. Allowed: LOW, MEDIUM, HIGH' });
    }
    changes.priority = normalizedPriority;
  }

  if (progress !== undefined) {
    const parsed = Number(progress);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
      return res.status(400).json({ message: 'Progress must be a number between 0 and 100' });
    }
    changes.progress = Math.round(parsed);
  }

  if (targetDate !== undefined) {
    const normalizedTargetDate = parseTargetDate(targetDate);
    if (normalizedTargetDate === undefined) {
      return res.status(400).json({ message: 'Invalid target date. Expected YYYY-MM-DD' });
    }
    changes.target_date = normalizedTargetDate;
  }

  // Column names come from the fixed keys above, never from the request
  const assignments = Object.keys(changes).map((column, i) => `${column} = $${i + 3}`);
  const { rows } = await pool.query(
    `UPDATE projects SET ${[...assignments, 'updated_at = NOW()'].join(', ')}
     WHERE id = $1 AND user_id = $2
     RETURNING ${PROJECT_COLUMNS}`,
    [id, req.user.id, ...Object.values(changes)]
  );

  if (rows.length === 0) {
    return res.status(404).json({ message: 'Project not found' });
  }
  return res.json(rows[0]);
});

exports.deleteProject = handle(async (req, res) => {
  const id = parseId(req.params.id);
  const result =
    id !== null &&
    (await pool.query('DELETE FROM projects WHERE id = $1 AND user_id = $2', [id, req.user.id]));

  if (!result || result.rowCount === 0) {
    return res.status(404).json({ message: 'Project not found' });
  }
  return res.json({ message: 'Project deleted', id });
});
