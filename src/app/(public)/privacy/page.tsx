import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "How Content Studio collects, encrypts, stores, and handles account, media, and social platform integration data.",
};

export default function PrivacyPolicyPage() {
  return (
    <article className="rounded-[12px] border border-border-subtle bg-surface p-6 shadow-[0_1px_2px_rgba(22,32,50,0.05)] sm:p-10">
      <header className="border-b border-border-subtle pb-6">
        <p className="text-[12px] font-medium leading-[1.3] text-text-muted">
          Legal
        </p>
        <h1 className="mt-1.5 text-[24px] font-semibold leading-[1.25] tracking-[-0.02em] text-text-primary">
          Privacy Policy
        </h1>
        <p className="mt-2 text-[12px] text-text-muted">
          Last updated: December 11, 2026
        </p>
      </header>

      <div className="mt-6 space-y-7 text-[14px] leading-[1.6] text-text-secondary">
        <section aria-labelledby="privacy-overview" className="space-y-2">
          <h2
            id="privacy-overview"
            className="text-[16px] font-semibold leading-[1.35] text-text-primary"
          >
            1. Overview
          </h2>
          <p>
            Content Studio is a personal short-form video workspace for
            planning, storing, scheduling, and publishing vertical clips to
            Instagram Reels, Facebook Reels, YouTube Shorts, and TikTok. This
            Privacy Policy explains what data is processed when you sign in to
            the workspace or connect your social media accounts.
          </p>
        </section>

        <section aria-labelledby="privacy-collect" className="space-y-2.5">
          <h2
            id="privacy-collect"
            className="text-[16px] font-semibold leading-[1.35] text-text-primary"
          >
            2. Information We Collect
          </h2>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <strong className="font-semibold text-text-primary">
                Account and authentication information:
              </strong>{" "}
              Your email address and authentication identifier provided through
              Supabase Auth (including Google sign-in when enabled).
            </li>
            <li>
              <strong className="font-semibold text-text-primary">
                Connected social account data:
              </strong>{" "}
              Platform account IDs, channel or page names, usernames or handles,
              OAuth access and refresh tokens, and token expiration timestamps
              received when you authorize a channel.
            </li>
            <li>
              <strong className="font-semibold text-text-primary">
                User-created content and workflow records:
              </strong>{" "}
              Uploaded video files, cover thumbnails, titles, hooks, scripts,
              per-platform captions, tags, scheduled publish times, publish
              execution logs, and manually entered performance metrics.
            </li>
          </ul>
        </section>

        <section aria-labelledby="privacy-use" className="space-y-2">
          <h2
            id="privacy-use"
            className="text-[16px] font-semibold leading-[1.35] text-text-primary"
          >
            3. How We Use Information
          </h2>
          <p>
            Information is used solely to authenticate workspace access, store
            and preview your media assets, and publish or schedule short-form
            videos to your connected channels at your explicit instruction. Your
            data is never sold, rented, or used for advertising, profiling, or
            unrelated analytics.
          </p>
        </section>

        <section aria-labelledby="privacy-third-party" className="space-y-2.5">
          <h2
            id="privacy-third-party"
            className="text-[16px] font-semibold leading-[1.35] text-text-primary"
          >
            4. Third-Party Services and Platform APIs
          </h2>
          <p>
            Content Studio relies on the following infrastructure and official
            platform APIs to operate:
          </p>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <strong className="font-semibold text-text-primary">
                Supabase:
              </strong>{" "}
              Authentication and PostgreSQL database storage with Row Level
              Security (RLS).
            </li>
            <li>
              <strong className="font-semibold text-text-primary">
                Cloudflare R2:
              </strong>{" "}
              Private object storage for video files and thumbnails accessed via
              short-lived presigned URLs.
            </li>
            <li>
              <strong className="font-semibold text-text-primary">
                Vercel:
              </strong>{" "}
              Application hosting and scheduled publishing execution.
            </li>
            <li>
              <strong className="font-semibold text-text-primary">
                Social platform APIs:
              </strong>{" "}
              Meta Graph API (Instagram Reels and Facebook Reels), YouTube Data
              API v3 (YouTube Shorts), and TikTok Content Posting API.
            </li>
          </ul>
          <p>
            Content Studio&apos;s use and transfer to any other app of
            information received from Google APIs will adhere to the{" "}
            <a
              href="https://developers.google.com/terms/api-services-user-data-policy"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-accent underline underline-offset-4 hover:text-accent-hover"
            >
              Google API Services User Data Policy
            </a>
            , including the Limited Use requirements.
          </p>
        </section>

        <section aria-labelledby="privacy-security" className="space-y-2">
          <h2
            id="privacy-security"
            className="text-[16px] font-semibold leading-[1.35] text-text-primary"
          >
            5. Data Security
          </h2>
          <p>
            OAuth access and refresh tokens are encrypted server-side using
            AES-256-GCM before being stored in the database and are never
            exposed to the browser. Database tables enforce PostgreSQL Row Level
            Security scoped to the authenticated user ID, and media files are
            transferred directly to Cloudflare R2 over HTTPS using presigned
            URLs.
          </p>
        </section>

        <section aria-labelledby="privacy-retention" className="space-y-2">
          <h2
            id="privacy-retention"
            className="text-[16px] font-semibold leading-[1.35] text-text-primary"
          >
            6. Data Retention and Deletion
          </h2>
          <p>
            Disconnecting a social channel in Settings immediately deletes its
            stored OAuth tokens from the database. You can also revoke Content
            Studio&apos;s access at any time through your{" "}
            <a
              href="https://myaccount.google.com/permissions"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-accent underline underline-offset-4 hover:text-accent-hover"
            >
              Google Account permissions
            </a>
            , Meta account settings, or TikTok account settings. Deleting a
            content item removes its associated database records.
          </p>
        </section>

        <section aria-labelledby="privacy-changes" className="space-y-2">
          <h2
            id="privacy-changes"
            className="text-[16px] font-semibold leading-[1.35] text-text-primary"
          >
            7. Changes and Contact
          </h2>
          <p>
            Updates to this Privacy Policy are reflected by the Last updated
            date at the top of this page. For privacy questions or data deletion
            requests, contact the operator of this Content Studio workspace.
          </p>
        </section>
      </div>
    </article>
  );
}
