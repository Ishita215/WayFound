import '@fontsource-variable/manrope';
import { QueryClientProvider } from '@tanstack/react-query';
import { BarChart3, Bell, Building2, Flag, Gauge, HeartHandshake, Heart, ListChecks, MapPin, MessageSquareWarning, Settings2, ShieldCheck, Star, UserRound, Users as UsersIcon } from 'lucide-react';
import { Component, StrictMode, lazy, type ComponentType, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { AppShell, Protected } from './components/AppShell.tsx';
import { Layout } from './components/Layout.tsx';
import { Opening } from './components/Opening.tsx';
import { ToastProvider } from './components/ui.tsx';
import './index.css';
import { queryClient } from './lib/api.ts';
import { SessionProvider } from './lib/session.tsx';
import Home from './pages/public/Home.tsx';

const pick = <M extends Record<string, any>>(load: () => Promise<M>, name: keyof M & string = 'default') => lazy(async () => ({ default: (await load())[name] as ComponentType }));
const info = () => import('./pages/public/Info.tsx'), auth = () => import('./pages/auth/Auth.tsx'), lists = () => import('./pages/dashboard/Lists.tsx'), biz = () => import('./pages/business/Business.tsx'), admin = () => import('./pages/admin/Admin.tsx'), firms = () => import('./pages/public/Businesses.tsx');
const About = pick(info, 'About'), How = pick(info, 'HowItWorks'), Guide = pick(info, 'Guide'), Contact = pick(info, 'Contact'), Privacy = pick(info, 'Privacy'), Terms = pick(info, 'Terms'), NotFound = pick(info, 'NotFound');
const Explore = pick(() => import('./pages/public/Explore.tsx')), PlacePage = pick(() => import('./pages/public/PlacePage.tsx')), MapPage = pick(() => import('./pages/public/MapPage.tsx')), Community = pick(() => import('./pages/public/Community.tsx')), PostPage = pick(() => import('./pages/public/PostPage.tsx')), Businesses = pick(firms), BusinessPage = pick(firms, 'BusinessPage');
const Topics = pick(() => import('./pages/public/Topics.tsx')), Impact = pick(() => import('./pages/public/Impact.tsx')), Ultron = pick(() => import('./pages/public/Ultron.tsx')), Start = pick(() => import('./pages/public/Start.tsx'));
const Login = pick(auth, 'Login'), Register = pick(auth, 'Register'), Forgot = pick(auth, 'Forgot'), Reset = pick(auth, 'Reset'), Onboarding = pick(() => import('./pages/auth/Onboarding.tsx'));
const Dash = pick(() => import('./pages/dashboard/Overview.tsx')), Profile = pick(() => import('./pages/dashboard/Profile.tsx')), Preferences = pick(() => import('./pages/dashboard/Preferences.tsx')), Saved = pick(lists, 'SavedPlaces'), MyReports = pick(lists, 'MyReports'), MyReviews = pick(lists, 'MyReviews'), Contributions = pick(lists, 'Contributions'), Notifications = pick(lists, 'Notifications');
const BDash = pick(biz, 'Dashboard'), BProfile = pick(biz, 'BusinessProfile'), BAccess = pick(biz, 'Accessibility'), BReports = pick(biz, 'BusinessReports'), BAna = pick(biz, 'Analytics');
const AOver = pick(admin, 'Overview'), AUsers = pick(admin, 'Users'), ALoc = pick(admin, 'Locations'), ARep = pick(admin, 'Reports'), AVer = pick(admin, 'Verifications'), AAna = pick(admin, 'AdminAnalytics'), AMod = pick(admin, 'Moderation');

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <main className="wrap py-24 text-center"><h1 className="text-3xl">This page stopped working</h1><p className="mt-3">Your saved information is safe. Reload to continue.</p><button className="btn btn-primary mt-6" onClick={() => location.reload()}>Reload the page</button></main> : this.props.children; }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode><Boundary><QueryClientProvider client={queryClient}><SessionProvider><ToastProvider><Opening /><BrowserRouter><Routes>
    <Route element={<Layout />}>
      <Route index element={<Home />} />
      <Route path="about" element={<About />} /><Route path="how-it-works" element={<How />} /><Route path="accessibility-guide" element={<Guide />} /><Route path="contact" element={<Contact />} /><Route path="privacy" element={<Privacy />} /><Route path="terms" element={<Terms />} />
      <Route path="needs" element={<Topics />} /><Route path="start" element={<Start />} /><Route path="ultron" element={<Ultron />} /><Route path="assistant" element={<Navigate to="/ultron" replace />} /><Route path="impact" element={<Impact />} />
      <Route path="explore" element={<Explore />} /><Route path="explore/:locationId" element={<PlacePage />} /><Route path="accessibility-map" element={<MapPage />} />
      <Route path="community" element={<Community />} /><Route path="community/:postId" element={<PostPage />} /><Route path="businesses" element={<Businesses />} /><Route path="businesses/:businessId" element={<BusinessPage />} />
      <Route path="login" element={<Login />} /><Route path="register" element={<Register />} /><Route path="forgot-password" element={<Forgot />} /><Route path="reset-password" element={<Reset />} />
      <Route element={<Protected />}>
        <Route path="onboarding" element={<Onboarding />} />
        <Route path="dashboard" element={<AppShell label="Your account" links={[['/dashboard', 'Overview', Gauge], ['/dashboard/profile', 'Profile', UserRound], ['/dashboard/preferences', 'Preferences', Settings2], ['/dashboard/saved-places', 'Saved places', Heart], ['/dashboard/my-reports', 'My reports', Flag], ['/dashboard/my-reviews', 'My reviews', Star], ['/dashboard/contributions', 'Contributions', HeartHandshake], ['/dashboard/notifications', 'Notifications', Bell]]} />}>
          <Route index element={<Dash />} /><Route path="profile" element={<Profile />} /><Route path="preferences" element={<Preferences />} /><Route path="saved-places" element={<Saved />} /><Route path="my-reports" element={<MyReports />} /><Route path="my-reviews" element={<MyReviews />} /><Route path="contributions" element={<Contributions />} /><Route path="notifications" element={<Notifications />} />
        </Route>
        <Route path="business" element={<AppShell label="Business portal" links={[['/business/dashboard', 'Dashboard', Gauge], ['/business/profile', 'Profile', Building2], ['/business/accessibility', 'Accessibility', ListChecks], ['/business/reports', 'Reports', Flag], ['/business/analytics', 'Analytics', BarChart3]]} />}>
          <Route index element={<Navigate to="/business/dashboard" replace />} /><Route path="dashboard" element={<BDash />} /><Route path="profile" element={<BProfile />} /><Route path="accessibility" element={<BAccess />} /><Route path="reports" element={<BReports />} /><Route path="analytics" element={<BAna />} />
        </Route>
      </Route>
      <Route element={<Protected roles={['admin']} />}>
        <Route path="admin" element={<AppShell label="Administration" links={[['/admin', 'Overview', Gauge], ['/admin/users', 'Users', UsersIcon], ['/admin/locations', 'Places', MapPin], ['/admin/reports', 'Reports', Flag], ['/admin/verifications', 'Verification', ShieldCheck], ['/admin/analytics', 'Analytics', BarChart3], ['/admin/moderation', 'Moderation', MessageSquareWarning]]} />}>
          <Route index element={<AOver />} /><Route path="users" element={<AUsers />} /><Route path="locations" element={<ALoc />} /><Route path="reports" element={<ARep />} /><Route path="verifications" element={<AVer />} /><Route path="analytics" element={<AAna />} /><Route path="moderation" element={<AMod />} />
        </Route>
      </Route>
      <Route path="*" element={<NotFound />} />
    </Route>
  </Routes></BrowserRouter></ToastProvider></SessionProvider></QueryClientProvider></Boundary></StrictMode>,
);
