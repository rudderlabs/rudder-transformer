import Router from '@koa/router';
import { withPublicAddressesOnly } from '../adapters/network';
import { EventTestController } from '../controllers/eventTest';
import { DestinationValidationMiddleware } from '../middlewares/destinationValidation';

const router = new Router({ prefix: '/test-router' });

// The caller picks the destination host and reads the response, so only public hosts are reachable.
// ALLOW_IP_RANGES exempts a range, but for fetch() in user transformations as well.
router.use((_ctx, next) => withPublicAddressesOnly(next));

router.post('/custom_audience/parse-template', EventTestController.parseCustomAudienceTemplate);
router.post('/http/parse-template', EventTestController.parseHttpTemplate);
router.post(
  '/:version/:destination/batch',
  DestinationValidationMiddleware.pathParam,
  EventTestController.testEventV2,
);
router.post(
  '/:version/:destination',
  DestinationValidationMiddleware.pathParam,
  EventTestController.testEvent,
);
router.get('/:version/health', EventTestController.status);

const testEventRoutes = router.routes();
export default testEventRoutes;
