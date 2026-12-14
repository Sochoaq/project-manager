const { randomBytes } = require('crypto');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const target = path.join(root, '.env');

const secrets = {
  JWT_SECRET: randomBytes(48).toString('hex'),
  DB_PASSWORD: randomBytes(24).toString('hex'),
};

let content = fs.readFileSync(path.join(root, '.env.example'), 'utf8');
for (const [name, value] of Object.entries(secrets)) {
  const line = new RegExp(`^${name}=.*$`, 'm');
  if (!line.test(content)) {
    console.error(`${name} is missing from .env.example`);
    process.exit(1);
  }
  content = content.replace(line, `${name}=${value}`);
}

try {
  // "wx" fails if the file exists, so current secrets are never overwritten
  fs.writeFileSync(target, content, { flag: 'wx', mode: 0o600 });
} catch (error) {
  if (error.code !== 'EEXIST') {
    throw error;
  }
  console.error('backend/.env already exists. Rename it first if you want new secrets.');
  process.exit(1);
}

console.log('Created backend/.env with new random secrets.');
console.log('Set the same DB_PASSWORD in PostgreSQL if the database already exists.');
