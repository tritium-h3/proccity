// Fingerprints of each template version at fixed inputs (templates.test.ts). A change that alters
// one needs the template's version raised and the new fingerprints recorded here; old versions
// stay listed with theirs (gable-house 1 and 2 took side roles, which descriptions no longer have). PRINT_FINGERPRINTS=1 npx vitest run src/templates prints them.

export const FINGERPRINTS: Record<string, string> = {
  'massing@1/defaults': '910038dd',
  'massing@1/min': '5fd38435',
  'massing@1/max': '066c22c5',
  'massing@1/skewed corner on a plinth': 'dbf4caad',
  'gable-house@1/defaults': '73f061a5',
  'gable-house@1/min': 'f988c941',
  'gable-house@1/max': 'c110b1a9',
  'gable-house@1/skewed corner on a plinth': 'f500450b',
  'gable-house@2/defaults': '33c604f1',
  'gable-house@2/min': '1576aa4d',
  'gable-house@2/max': '60684525',
  'gable-house@2/skewed corner on a plinth': 'd2b9fe1b',
  'gable-house@3/defaults': '8f4e2411',
  'gable-house@3/min': '6c855b24',
  'gable-house@3/max': 'c2d92b01',
  'gable-house@3/skewed corner on a plinth': '5252a44f',
  'barrier@1/defaults': 'c4f3e46d',
  'barrier@1/min': '21a153ed',
  'barrier@1/max': 'b519b4fd',
  'barrier@1/skewed corner on a plinth': 'b0f0c9bd',
};
