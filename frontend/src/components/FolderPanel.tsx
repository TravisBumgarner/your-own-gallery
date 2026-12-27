import { ScrollView } from 'react-native';

import { useCatalog } from '../lib/catalog';
import FolderTree from './FolderTree';

interface FolderPanelProps {
  folder: string;
  onFolderChange: (folder: string) => void;
  onClose: () => void;
}

export default function FolderPanel({
  folder,
  onFolderChange,
  onClose,
}: FolderPanelProps) {
  const folders = useCatalog()?.folders ?? [];

  return (
    <ScrollView style={{ flex: 1 }}>
      <FolderTree
        folders={folders}
        selected={folder}
        onSelect={(next) => {
          onFolderChange(next);
          onClose();
        }}
      />
    </ScrollView>
  );
}
