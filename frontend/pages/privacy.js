export default function PrivacyPolicy() {
  return (
    <main className="legal-page">
      <a className="back" href="/">
        NextOffer
      </a>
      <h1>Privacy Policy</h1>
      <p>
        NextOffer collects the information you provide when signing up, including
        your name, email, job preferences, experience level, and Telegram
        activation details. This is used to match and deliver job opportunities.
      </p>
      <p>
        We also collect lightweight product feedback and basic usage context to
        understand what is confusing, useful, or missing. We do not sell personal
        data.
      </p>
      <p>
        To request deletion or ask a question, contact{" "}
        <a href="mailto:hello@nextoffer.dev">hello@nextoffer.dev</a>.
      </p>

      <style jsx>{`
        .legal-page {
          width: min(760px, calc(100% - 32px));
          margin: 0 auto;
          padding: 56px 0;
          color: #101418;
          font-family:
            Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont,
            "Segoe UI", Arial, sans-serif;
        }

        .back,
        a {
          color: #0f8f5f;
          font-weight: 900;
          text-decoration: none;
        }

        h1 {
          margin: 24px 0 18px;
          font-size: clamp(2.4rem, 6vw, 4rem);
          line-height: 1;
        }

        p {
          color: #526273;
          font-size: 1rem;
          line-height: 1.7;
        }
      `}</style>
    </main>
  );
}
