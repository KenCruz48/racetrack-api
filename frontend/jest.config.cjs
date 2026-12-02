// RACE-73: Jest ejecuta solo tests_jest/. Las pruebas de src/ siguen en Vitest.
module.exports = {
  testEnvironment: 'jsdom',
  testMatch: ['<rootDir>/tests_jest/**/*.test.jsx'],
  setupFilesAfterEnv: ['<rootDir>/tests_jest/setup.cjs'],
  restoreMocks: true,
  transform: {
    '\\.jsx?$': ['babel-jest', {
      babelrc: false,
      configFile: false,
      presets: [
        ['@babel/preset-env', { targets: { node: 'current' } }],
        ['@babel/preset-react', { runtime: 'automatic' }],
      ],
      plugins: [require.resolve('./tests_jest/vite-env-plugin.cjs')],
    }],
  },
  // Incluye también los archivos que ninguna prueba carga.
  collectCoverageFrom: ['src/**/*.{js,jsx}', '!src/**/*.test.{js,jsx}'],
  coverageReporters: ['text', 'html', 'json', 'json-summary'],
}
