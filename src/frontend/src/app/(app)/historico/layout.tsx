import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Histórico de consultas — KapiTrace',
  description: 'Relatório das consultas feitas na sua conta.',
};

export default function HistoryLayout({ children }: { children: ReactNode }) {
  return children;
}
