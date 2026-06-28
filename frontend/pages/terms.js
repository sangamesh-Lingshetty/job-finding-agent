export default function TermsOfService() {
  return (
    <main className="legal-page">
      <a className="back" href="/">
        NextOffer
      </a>
      <h1>Terms of Service</h1>
      <p>
        NextOffer helps discover and filter public job opportunities, but it does
        not guarantee job availability, interview selection, or hiring outcomes.
      </p>
      <p>
        Job listings may change, close, or contain inaccurate details from the
        original source. Always review the company page before applying.
      </p>
      <p>
        By using NextOffer, you agree to use the service responsibly and not
        abuse the preview, signup, Telegram, or feedback flows.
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

        .back {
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
