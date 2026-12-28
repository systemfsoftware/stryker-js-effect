import { layerDigest, layerSecureRandom } from '@effect/platform-node/NodeCrypto'
import { layer as nodeServicesLayer } from '@effect/platform-node/NodeServices'
import * as Layer from 'effect/Layer'

import { BakedFixtureCache } from '../fixtures/fixture-cache.service.js'
import { layer as strykerCliRunnerLayer } from './stryker-cli-runner.service.js'

export const HarnessPlatformLive = Layer.mergeAll(nodeServicesLayer, layerSecureRandom, layerDigest)

export const HarnessServicesLive = Layer.mergeAll(BakedFixtureCache.layer, strykerCliRunnerLayer)

export const IntegrationHarnessLive = HarnessServicesLive.pipe(Layer.provideMerge(HarnessPlatformLive))
