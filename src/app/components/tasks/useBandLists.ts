import { useEffect, useState } from 'react';
import { listTemplates, starterLists, type TaskTemplate } from '@/lib/services/taskTemplates';

/** The band's to-do lists with something in them, or the ready-made ones for a band with none. */
export function useBandLists(bandId: string | null | undefined): [TaskTemplate[], React.Dispatch<React.SetStateAction<TaskTemplate[]>>] {
  const [lists, setLists] = useState<TaskTemplate[]>([]);
  useEffect(() => {
    if (!bandId) return;
    let gone = false;
    void listTemplates(bandId).then(({ data }) => {
      if (gone || !data) return;
      const full = data.filter((l) => l.tasks.length > 0);
      setLists(full.length > 0 ? full : starterLists(bandId));
    });
    return () => {
      gone = true;
    };
  }, [bandId]);
  return [lists, setLists];
}
