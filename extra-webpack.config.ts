import * as NodePolyfillPlugin from 'node-polyfill-webpack-plugin';
import * as webpack from 'webpack';

module.exports = {
  node: { global: true },
  plugins: [
    // libp2p imports node:stream and other node: specifiers. Webpack 5 does
    // not polyfill that scheme; strip it so the polyfill plugin can resolve them.
    new webpack.NormalModuleReplacementPlugin(/^node:/, (resource: { request: string }) => {
      resource.request = resource.request.replace(/^node:/, '');
    }),
    new NodePolyfillPlugin()
  ]
};
