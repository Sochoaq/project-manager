import { inject } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';
import { Login } from './pages/login/login';
import { ProjectsComponent } from './pages/projects/projects';

const requireToken: CanActivateFn = () =>
  localStorage.getItem('token') ? true : inject(Router).createUrlTree(['/login']);

export const routes: Routes = [
  { path: 'login', component: Login },
  { path: 'projects', component: ProjectsComponent, canActivate: [requireToken] },
  { path: '', redirectTo: 'login', pathMatch: 'full' }
];
