require('dotenv').config();
const modules = [
  './services/loggingService',
  './services/retryHandler',
  './services/jobQueue',
  './services/resultCache',
  './services/identityCache',
  './services/entityDetectionService',
  './services/identityResolverService',
  './services/internetImageFetcher',
  './services/referenceImageValidator',
  './services/promptGeneratorService',
  './services/imageGenerationService',
  './services/identityControlService',
  './services/faceRefinementService',
  './services/cloudStorageService',
  './services/workflowOrchestrator',
  './controllers/imageController',
  './routes/imageRoutes',
  './routes/chatRoutes',
  './models/Image',
  './models/Chat',
];
let allOk = true;
for (const m of modules) {
  try {
    require(m);
    console.log(`✅ ${m}`);
  } catch(e) {
    console.error(`❌ ${m}: ${e.message}`);
    allOk = false;
  }
}
console.log(allOk ? '\n✅ ALL MODULES OK' : '\n❌ SOME MODULES FAILED');
