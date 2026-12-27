const { withGradleProperties } = require('expo/config-plugins')

/** The camera library needs more memory to compile than new projects allow. */
module.exports = (config) =>
  withGradleProperties(config, (config) => {
    const key = 'org.gradle.jvmargs'
    config.modResults = config.modResults.filter((item) => item.key !== key)
    config.modResults.push({ type: 'property', key, value: '-Xmx4g -XX:MaxMetaspaceSize=1g' })
    return config
  })
