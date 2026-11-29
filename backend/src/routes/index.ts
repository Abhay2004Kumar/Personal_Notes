import { Router } from 'express';
import { getCurrentUser, login, register } from '../controllers/authController';
import {
  batchSyncBlocks,
  deleteBlock,
  getPageBlocks,
  updateBlock,
} from '../controllers/blockController';
import { getHealth } from '../controllers/healthController';
import {
  createPage,
  deletePage,
  listPages,
  updatePage,
} from '../controllers/pageController';
import {
  getPageShareSettings,
  getSharedPageBlocksById,
  getSharedPageByToken,
  listSharedWithMe,
  updatePageShareSettings,
} from '../controllers/shareController';
import { uploadImage } from '../controllers/uploadController';
import { optionalAuth, requireAuth } from '../middleware/authMiddleware';
import { createImageUploadMiddleware } from '../middleware/uploadMiddleware';

export function createApiRouter(): Router {
  const router = Router();
  const imageUpload = createImageUploadMiddleware();

  // Public & optional-auth routes
  router.get('/health', getHealth);
  router.post('/auth/register', register);
  router.post('/auth/login', login);
  router.get('/share/:token', optionalAuth, getSharedPageByToken);

  // Authenticated workspace routes (strictly scoped by req.user.userId)
  router.use(requireAuth);

  router.get('/auth/me', getCurrentUser);

  router.get('/pages', listPages);
  router.post('/pages', createPage);
  router.patch('/pages/:id', updatePage);
  router.delete('/pages/:id', deletePage);
  router.get('/pages/:id/blocks', getPageBlocks);
  router.get('/pages/:id/share', getPageShareSettings);
  router.patch('/pages/:id/share', updatePageShareSettings);

  router.get('/shared-with-me', listSharedWithMe);
  router.get('/shared-pages/:id/blocks', getSharedPageBlocksById);

  router.post('/blocks/batch', batchSyncBlocks);
  router.patch('/blocks/:id', updateBlock);
  router.delete('/blocks/:id', deleteBlock);

  router.post('/uploads/image', imageUpload.single('file'), uploadImage);

  return router;
}
