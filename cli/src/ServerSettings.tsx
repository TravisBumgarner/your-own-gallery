import React from 'react';
import { Box, Text } from 'ink';
import {
  DEPLOY_PARAMS,
  loadDeployParams,
  saveDeployParams,
} from './deployParams.js';
import { ParamForm } from './ParamForm.js';

/** Edit and save the connection to the site's server. Asked once before the
 * first run, then only from Settings. Values persist field-by-field. */
export function ServerSettings({
  onDone,
  onBack,
}: {
  onDone: () => void;
  onBack: () => void;
}) {
  return (
    <Box flexDirection="column">
      <Text bold>Server settings</Text>
      <Text dimColor>Where your site runs. Enter keeps each saved value.</Text>
      <ParamForm
        fields={DEPLOY_PARAMS}
        initial={loadDeployParams()}
        onPersist={saveDeployParams}
        onSubmit={(v) => {
          saveDeployParams(v);
          onDone();
        }}
        onCancel={onBack}
      />
    </Box>
  );
}
