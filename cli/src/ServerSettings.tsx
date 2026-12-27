import React from 'react';
import { Box, Text } from 'ink';
import {
  DEPLOY_PARAMS,
  loadDeployParams,
  saveDeployParams,
} from './deployParams.js';
import { ParamForm } from './ParamForm.js';

/** Edit and save the connection to the site's server. Asked once, before
 * the first run, and again only if the download can't connect. Values persist field-by-field. */
export function ServerSettings({
  onDone,
  onBack,
}: {
  onDone: () => void;
  onBack: () => void;
}) {
  return (
    <Box flexDirection="column">
      <Text bold>Your site’s server</Text>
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
