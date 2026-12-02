/** The Worked All site (004 contracts/pages.md): routes inside the frame. 006 adds the public pages. */
import { useEffect } from 'react';
import { matchPath, RouterProvider, useRouter } from '@sdarc/radio-kit/web';
import { Layout } from './frame/Layout.js';
import { AppStateProvider, useApp } from './lib/app-state.js';
import { Account } from './pages/Account.js';
import { Enter } from './pages/Enter.js';
import { Home } from './pages/Home.js';
import { MyContacts } from './pages/MyContacts.js';
import { NewContact } from './pages/NewContact.js';
import { NotFound } from './pages/NotFound.js';
import { Recover } from './pages/Recover.js';
import { Register } from './pages/Register.js';
import { SignIn } from './pages/SignIn.js';
import { Upload } from './pages/Upload.js';

const TITLES: Record<string, string> = {
  '/': 'Contests',
  '/register': 'Register',
  '/signin': 'Sign in',
  '/recover': 'Recover your key',
  '/account': 'Your account',
  '/upload': 'Upload a log',
  '/contacts/new': 'Add a contact',
};

function Routes() {
  const { path } = useRouter();
  const { config } = useApp();
  const enter = matchPath('/contests/:id/enter', path);
  const mine = matchPath('/contests/:id/my-contacts', path);
  useEffect(() => {
    const page = enter ? 'Enter a contest' : mine ? 'Your contacts' : (TITLES[path] ?? 'Not found');
    document.title = `${page} · ${config?.clubName ?? 'Club'} Worked All`;
  }, [path, enter, mine, config?.clubName]);

  if (enter) return <Enter contestId={enter.id!} />;
  if (mine) return <MyContacts contestId={mine.id!} />;
  switch (path) {
    case '/':
      return <Home />;
    case '/register':
      return <Register />;
    case '/signin':
      return <SignIn />;
    case '/recover':
      return <Recover />;
    case '/account':
      return <Account />;
    case '/upload':
      return <Upload />;
    case '/contacts/new':
      return <NewContact />;
    default:
      return <NotFound />;
  }
}

export function App() {
  return (
    <RouterProvider>
      <AppStateProvider>
        <Layout>
          <Routes />
        </Layout>
      </AppStateProvider>
    </RouterProvider>
  );
}
