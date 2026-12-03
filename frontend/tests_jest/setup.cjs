const { TextDecoder, TextEncoder } = require('node:util')

// React Router los necesita y jest-environment-jsdom no los expone.
globalThis.TextEncoder ??= TextEncoder
globalThis.TextDecoder ??= TextDecoder

require('@testing-library/jest-dom')

afterEach(() => sessionStorage.clear())
