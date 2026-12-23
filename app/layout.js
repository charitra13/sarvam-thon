import { ThemeProvider } from "next-themes";
import { APP_NAME } from "../lib/app.js";
import "./globals.css";

const description = "Type a bill the way you say it.";
const images = [{ url: "/og-image.png", width: 1200, height: 630, alt: `${APP_NAME}: “sau rubber doms paanch wala” typed in, a finished bill line out.` }];

export const metadata = {
  title: { default: APP_NAME, template: `%s · ${APP_NAME}` },
  description,
  openGraph: { title: APP_NAME, description, siteName: APP_NAME, type: "website", images },
  twitter: { card: "summary_large_image", title: APP_NAME, description, images },
};

export default function RootLayout({ children }) {
  return (
    // next-themes sets the theme class before the page is painted, so the server's HTML differs.
    <html lang="en" suppressHydrationWarning>
      <body>
        <ThemeProvider attribute="class" disableTransitionOnChange>{children}</ThemeProvider>
      </body>
    </html>
  );
}
