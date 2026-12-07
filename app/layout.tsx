import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CODEFORENSIC AI: evidence-first project security analysis",
  description: "Upload your project. Find evidence-backed security risks. Understand them with AI. Improve and rescan.",
};

const themeInit = `try{var t=localStorage.getItem("cf-theme");if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t)}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
      </head>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
