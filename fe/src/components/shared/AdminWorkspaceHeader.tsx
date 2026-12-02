import type { ReactNode } from 'react';

export interface AdminWorkspaceHeaderProps {
  section:string;
  title:string;
  description:string;
  children?:ReactNode;
}

export function AdminWorkspaceHeader({section,title,description,children}:AdminWorkspaceHeaderProps){
  return <header className="flex flex-col justify-between gap-5 xl:flex-row xl:items-center">
    <div className="min-w-0 max-w-2xl">
      <nav className="text-xs text-slate-400">{section} <span className="mx-1.5">/</span> <span className="font-medium text-emerald-700">{title}</span></nav>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
      <p className="mt-2 text-xs leading-5 text-slate-500">{description}</p>
    </div>
    <div className="flex shrink-0 flex-wrap items-center gap-2 [&>button]:min-h-10 [&>button]:rounded-xl [&>button]:text-xs [&>button]:font-semibold">{children}</div>
  </header>;
}
