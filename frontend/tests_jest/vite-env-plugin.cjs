// Vite reemplaza import.meta.env al compilar; Jest usa CommonJS y no lo admite.
// Este plugin de Babel hace el reemplazo solo durante las pruebas.
module.exports = ({ types: t }) => ({
  visitor: {
    MemberExpression(path) {
      const { object, property, computed } = path.node
      if (!computed && t.isMetaProperty(object) && property.name === 'env') {
        path.replaceWith(t.valueToNode({ BASE_URL: '/app/' }))
      }
    },
  },
})
