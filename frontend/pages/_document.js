import { Html, Head, Main, NextScript } from "next/document";

export default function Document() {
  return (
    <Html lang="en">
      <Head>
        <link rel="icon" href="/nextoffer-icon.svg" type="image/svg+xml" />
        <link rel="apple-touch-icon" href="/nextoffer-icon.svg" />
        <meta name="theme-color" content="#071113" />
      </Head>
      <body>
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
