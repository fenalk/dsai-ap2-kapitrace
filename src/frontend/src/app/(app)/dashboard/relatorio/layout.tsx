import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Relatório da watchlist — KapiTrace',
  description: 'Relatório em PDF dos indicadores monitorados na sua conta.',
};

export default function ReportLayout({ children }: { children: ReactNode }) {
  return children;
}
