import type { Metadata } from "next";
import { Inter, Source_Serif_4 } from "next/font/google";
import { AppRouterCacheProvider } from "@mui/material-nextjs/v16-appRouter";
import { ThemeProvider } from "@mui/material/styles";
import CssBaseline from "@mui/material/CssBaseline";
import theme from "@/theme";
import { APP_NAME, TITLE_TEMPLATE } from "@/lib/metadata/titles";
import "./globals.css";

// Body/UI font (Inter) and the editorial serif used for headings and the
// wordmark (Source Serif 4), matching the Figma prototype.
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const sourceSerif = Source_Serif_4({
  variable: "--font-source-serif",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  // Each page supplies the descriptive "%s" part; routes with no own title fall
  // back to the app name (WCAG SC 2.4.2 — unique, descriptive page titles).
  title: {
    template: TITLE_TEMPLATE,
    default: APP_NAME,
  },
  description:
    "Turn hidden experience into defensible, honest evidence for interviews and portfolios.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${sourceSerif.variable}`}>
      <body>
        <AppRouterCacheProvider>
          <ThemeProvider theme={theme}>
            <CssBaseline />
            {children}
          </ThemeProvider>
        </AppRouterCacheProvider>
      </body>
    </html>
  );
}
