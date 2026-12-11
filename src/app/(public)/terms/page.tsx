import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms of Service",
  description:
    "Terms governing access to and use of the Content Studio short-form video workspace and connected platform integrations.",
};

export default function TermsOfServicePage() {
  return (
    <article className="rounded-[12px] border border-border-subtle bg-surface p-6 shadow-[0_1px_2px_rgba(22,32,50,0.05)] sm:p-10">
      <header className="border-b border-border-subtle pb-6">
        <p className="text-[12px] font-medium leading-[1.3] text-text-muted">
          Legal
        </p>
        <h1 className="mt-1.5 text-[24px] font-semibold leading-[1.25] tracking-[-0.02em] text-text-primary">
          Terms of Service
        </h1>
        <p className="mt-2 text-[12px] text-text-muted">
          Last updated: December 11, 2026
        </p>
      </header>

      <div className="mt-6 space-y-7 text-[14px] leading-[1.6] text-text-secondary">
        <section aria-labelledby="terms-acceptance" className="space-y-2">
          <h2
            id="terms-acceptance"
            className="text-[16px] font-semibold leading-[1.35] text-text-primary"
          >
            1. Acceptance of Terms
          </h2>
          <p>
            By accessing or using Content Studio, you agree to be bound by these
            Terms of Service. If you do not agree to these terms, do not access
            or use the application.
          </p>
        </section>

        <section aria-labelledby="terms-description" className="space-y-2">
          <h2
            id="terms-description"
            className="text-[16px] font-semibold leading-[1.35] text-text-primary"
          >
            2. Description of Service
          </h2>
          <p>
            Content Studio is a private, owner-operated workspace for planning,
            storing, scheduling, and publishing short-form vertical videos to
            connected Instagram Reels, Facebook Reels, YouTube Shorts, and
            TikTok accounts.
          </p>
        </section>

        <section aria-labelledby="terms-security" className="space-y-2">
          <h2
            id="terms-security"
            className="text-[16px] font-semibold leading-[1.35] text-text-primary"
          >
            3. Access and Account Security
          </h2>
          <p>
            Access is restricted to authorized account holders. You are
            responsible for maintaining the confidentiality of your sign-in
            credentials and for all actions taken through your workspace and
            connected social media accounts.
          </p>
        </section>

        <section aria-labelledby="terms-content" className="space-y-2">
          <h2
            id="terms-content"
            className="text-[16px] font-semibold leading-[1.35] text-text-primary"
          >
            4. User Content and Ownership
          </h2>
          <p>
            You retain full ownership and intellectual property rights to all
            videos, thumbnails, scripts, captions, and metadata you upload or
            author in Content Studio. You are solely responsible for ensuring
            your content complies with applicable laws and the rules of each
            destination platform.
          </p>
        </section>

        <section aria-labelledby="terms-integrations" className="space-y-2.5">
          <h2
            id="terms-integrations"
            className="text-[16px] font-semibold leading-[1.35] text-text-primary"
          >
            5. Third-Party Platform Integrations
          </h2>
          <p>
            Publishing and scheduling rely on third-party APIs operated by Meta,
            Google/YouTube, and TikTok. Availability, processing times, media
            quotas, and rate limits are controlled by those providers.
          </p>
          <p>
            When connecting or publishing to YouTube, you also agree to be bound
            by the{" "}
            <a
              href="https://www.youtube.com/t/terms"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-accent underline underline-offset-4 hover:text-accent-hover"
            >
              YouTube Terms of Service
            </a>{" "}
            and acknowledge the{" "}
            <a
              href="https://policies.google.com/privacy"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-accent underline underline-offset-4 hover:text-accent-hover"
            >
              Google Privacy Policy
            </a>
            .
          </p>
        </section>

        <section aria-labelledby="terms-acceptable-use" className="space-y-2">
          <h2
            id="terms-acceptable-use"
            className="text-[16px] font-semibold leading-[1.35] text-text-primary"
          >
            6. Acceptable Use
          </h2>
          <p>
            You agree not to use Content Studio for unlawful activity,
            unauthorized access to accounts or infrastructure, or abusive
            automation that violates third-party platform terms or API policies.
          </p>
        </section>

        <section aria-labelledby="terms-disclaimers" className="space-y-2">
          <h2
            id="terms-disclaimers"
            className="text-[16px] font-semibold leading-[1.35] text-text-primary"
          >
            7. Disclaimers and Limitation of Liability
          </h2>
          <p>
            Content Studio is provided on an &ldquo;as is&rdquo; and &ldquo;as
            available&rdquo; basis without warranties of any kind. There is no
            guarantee of uninterrupted availability or exact scheduled delivery
            timing during third-party API outages, token expirations, or network
            disruptions.
          </p>
        </section>

        <section aria-labelledby="terms-termination" className="space-y-2">
          <h2
            id="terms-termination"
            className="text-[16px] font-semibold leading-[1.35] text-text-primary"
          >
            8. Termination and Changes
          </h2>
          <p>
            You may disconnect your social accounts or stop using Content Studio
            at any time. Updates to these Terms of Service will be posted on
            this page with an updated Last updated date.
          </p>
        </section>
      </div>
    </article>
  );
}
