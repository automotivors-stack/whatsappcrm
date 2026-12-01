import "./globals.css";
import { URL_SITE } from "../content/site.js";

export const metadata = {
  // Base de todos os endereços absolutos (canonical, Open Graph): o domínio oficial.
  metadataBase: new URL(URL_SITE),
  title: "Let's Touch Base.",
  description: "Intelligent Sales Workspace",
};

export default function RootLayout({ children }) {
  return (
    <html lang="pt-BR">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
