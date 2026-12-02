import { PortfolioShell } from "@/components/PortfolioShell";
import { getGitHubTelemetry } from "@/lib/github";
import { getProfileContent } from "@/lib/profile-store";

// On-Demand ISR: served instantly from Vercel Edge CDN (< 50ms TTFB).
// Edits in /admin call revalidatePath("/") to refresh immediately.
export const revalidate = 3600;

export default async function HomePage() {
  const content = await getProfileContent();
  const telemetry = await getGitHubTelemetry(content.meta.githubUsername);

  return <PortfolioShell content={content} telemetry={telemetry} />;
}
