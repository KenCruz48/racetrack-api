# RACE-75 — UAT para corredor y organizador

**Estado al 2 de diciembre de 2026:** en curso, sin aceptación firmada. Responsable: Vanessa Ruiz. Rama: `feature/RACE-75-uat`, desde `develop` `ceec2f6`.

| Casos | Aprobados | Fallidos | Pendientes | Bloqueados | Avance de ejecución |
|---|---|---|---|---|---|
| 46 | 7 | 0 | 0 | 39 | 15,2 % |

Los siete casos aprobados no necesitan cuenta: COR-06, COR-08, COR-13, COR-14, COR-21, ACC-01 y ACC-12. Falta que una persona confirme sus resultados. Ningún flujo con una cuenta de corredor u organizador se ha validado en producción.

## Archivos

| Archivo | Contenido |
|---|---|
| [Matriz_UAT_RACE-75.xlsx](Matriz_UAT_RACE-75.xlsx) | Casos, resumen automático, bloqueos, defectos, auditoría funcional y dependencias |
| [Informe_Ejecucion_UAT_RACE-75.docx](Informe_Ejecucion_UAT_RACE-75.docx) | Resultados de la ejecución |
| [Acta_Aceptacion_UAT_RACE-75.docx](Acta_Aceptacion_UAT_RACE-75.docx) | Borrador con espacios para las firmas reales |
| [produccion/](produccion/) | Capturas por ID de caso y `resultados.json` de la publicación |
| [local/](local/) | Comprobación previa en la demo. No aprueba casos |

`develop` avanzó después a `d919305`, con el avatar (RACE-65). Esa versión aún no se ha probado aquí.

Las carpetas `DISP-*` muestran si una pantalla está disponible. `EXP-01` y `EXP-02` corresponden a los defectos DEF-02 y DEF-03.

## Cómo repetir la ejecución

Requiere Google Chrome y las dependencias del proyecto instaladas.

```bash
node scripts/uat-race75.js produccion   # casos sin cuenta, no cambia datos
npm run demo:local                      # en otra terminal, para el modo local
node scripts/uat-race75.js local
```

El script no sobrescribe resultados: antes de repetir, hay que mover o renombrar la carpeta anterior.
