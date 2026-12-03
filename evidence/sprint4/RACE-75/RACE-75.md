# RACE-75 — UAT para corredor y organizador

**Estado al 2 de diciembre de 2026:** en curso, sin aceptación firmada. Responsable: Vanessa Ruiz. Rama: `feature/RACE-75-uat`, sobre `develop` `e2aed23`. Versión publicada probada: `prod` `5afe8ad`.

| Casos | Aprobados | Fallidos | Pendientes | Bloqueados | Avance de ejecución |
|---|---|---|---|---|---|
| 49 | 9 | 0 | 0 | 40 | 18,4 % |

Los nueve casos aprobados no necesitan cuenta: COR-03, COR-06, COR-08, COR-13, COR-14, COR-21, ACC-01, ACC-12 y ACC-13. Falta que una persona confirme sus resultados. Ningún flujo con una cuenta de corredor u organizador se ha validado en producción.

De los 40 casos bloqueados, 20 necesitan una cuenta o autorización y 20 dependen de funciones que están en `develop` pero no en producción.

## Segunda ejecución

El registro y el perfil ya están publicados. Por eso se repitieron los casos sin cuenta sobre `5afe8ad` y se añadieron COR-03 y ACC-13. No se crearon datos. También se añadieron ORG-13, ACC-14 y ACC-15 por RACE-67, RACE-68 y RACE-71; los tres están bloqueados hasta la publicación.

DEF-01 y DEF-03 están corregidos en `develop`, sin publicar. DEF-02, DEF-04 y OBS-01 siguen abiertos.

## Archivos

| Archivo | Contenido |
|---|---|
| [Matriz_UAT_RACE-75.xlsx](Matriz_UAT_RACE-75.xlsx) | Casos, resumen automático, bloqueos, defectos, auditoría funcional y dependencias |
| [Informe_Ejecucion_UAT_RACE-75.docx](Informe_Ejecucion_UAT_RACE-75.docx) | Resultados de la **primera** ejecución: 46 casos y 7 aprobados. Las cifras vigentes están en la matriz |
| [Acta_Aceptacion_UAT_RACE-75.docx](Acta_Aceptacion_UAT_RACE-75.docx) | Borrador con espacios para las firmas reales |
| [produccion/](produccion/) | Capturas por ID de caso y `resultados.json` de la primera ejecución |
| [produccion-5afe8ad/](produccion-5afe8ad/) | Capturas y resultados de la segunda ejecución |
| [local/](local/) | Comprobación previa en la demo. No aprueba casos |

Las carpetas `DISP-*` muestran si una pantalla está disponible. `EXP-01` y `EXP-02` corresponden a los defectos DEF-02 y DEF-03.

## Cómo repetir la ejecución

Requiere Google Chrome y las dependencias del proyecto instaladas.

```bash
node scripts/uat-race75.js produccion   # casos sin cuenta, no cambia datos
npm run demo:local                      # en otra terminal, para el modo local
node scripts/uat-race75.js local
```

El script no sobrescribe resultados. Para conservar una ejecución anterior, indique otra carpeta como segundo argumento, por ejemplo `node scripts/uat-race75.js produccion produccion-nueva`.
