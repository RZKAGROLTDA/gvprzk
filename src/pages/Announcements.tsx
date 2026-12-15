import React from 'react';
import { AnnouncementsPanel } from '@/components/announcements/AnnouncementsPanel';
import { useFiliaisList } from '@/hooks/useVacations';

/** Página inicial do GVPS: mural de Comunicados e Destaques. */
const Announcements: React.FC = () => {
  const { data: filiais = [] } = useFiliaisList();
  return <AnnouncementsPanel filiais={filiais as { id: string; nome: string }[]} />;
};

export default Announcements;
