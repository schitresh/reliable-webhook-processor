import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Webhook Processor',
  description: 'Operations view for webhook processing',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: 'system-ui, sans-serif', margin: 0, padding: 24, background: '#f7f7f5', color: '#1f1f1f' }}>
        {children}
      </body>
    </html>
  );
}
