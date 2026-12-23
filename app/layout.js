import "./globals.css";

export const metadata = {
  title: "Munshi · bills",
  description: "Bills, items and customers for the shop.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
