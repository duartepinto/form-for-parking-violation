/* Bundles the Ionic components used by the app (see ionic/bundle.js) into www/js/res/ionic.js,
   as one classic script, before cordova prepare */

const path = require('path')
const esbuild = require('esbuild')

module.exports = async function (context) {
  const projectRoot = context.opts.projectRoot
  console.log(`${context.hook} : ${path.relative(projectRoot, context.scriptLocation)}`)

  const outfile = path.join(projectRoot, 'www', 'js', 'res', 'ionic.js')
  await esbuild.build({
    entryPoints: [path.join(projectRoot, 'ionic', 'bundle.js')],
    outfile,
    bundle: true,
    format: 'iife',
    minify: !context.opts.options.debug,
    target: ['chrome89', 'safari15'],
    legalComments: 'none',
    logLevel: 'warning'
  })
  console.log(`  Ionic bundled into ${path.relative(projectRoot, outfile)}`)
}
