import { getCurrentUser } from '@/lib/auth';
import { LandingPage } from '@/components/landing/LandingPage';

export default async function RootPage() {
  // Check auth safely for subtle header CTA state ("Open Dashboard" vs "Sign in"),
  // while ALWAYS rendering the public landing page at /.
  let isAuthenticated = false;
  try {
    const user = await getCurrentUser();
    isAuthenticated = Boolean(user);
  } catch {
    isAuthenticated = false;
  }

  return <LandingPage isAuthenticated={isAuthenticated} />;
}
