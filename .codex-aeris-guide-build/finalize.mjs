import path from 'node:path';
import { pathToFileURL } from 'node:url';
const ROOT = 'D:/Faculty/ai2/Project/1.3 full Project demo';
const SKILL_DIR = 'C:/Users/TOSHIBA/.codex/plugins/cache/openai-primary-runtime/presentations/26.1123.11515/skills/presentations';
const { finalizePresentation } = await import(pathToFileURL(path.join(SKILL_DIR,'container_tools/artifact_tool_utils.mjs')).href);
const candidatePath = path.join(ROOT,'.codex-aeris-guide-build','user_guide_draft.pptx');
const finalPath = path.join(ROOT,'docs','user_guide_english.pptx');
const receiptPath = path.join(ROOT,'.codex-aeris-guide-build','user_guide_english.validation.json');
const result = await finalizePresentation({
  explicitTotalSlideCount: 15,
  workspaceDir: ROOT,
  candidatePath,
  finalPath,
  pythonExecutable: 'C:/Users/TOSHIBA/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe',
  integrityValidatorPath: path.join(SKILL_DIR,'container_tools/inspect_presentation_package_integrity.py'),
  layoutValidatorPath: path.join(SKILL_DIR,'container_tools/inspect_presentation_layout_geometry.py'),
  layoutArgs: ['--expected-slide-size-emu','12192000,6858000','--validate-bullet-geometry','--validate-heading-fit'],
  requiredNativeTableOwnerSlides: [],
  requiredNativeChartOwnerSlides: [],
  fontPolicy: { basis: 'design', families: ['Arial'], scriptFonts: { cs: 'Arial' } },
  verifyArtifactToolImport: true,
  receiptPath,
});
console.log(JSON.stringify(result,null,2));
