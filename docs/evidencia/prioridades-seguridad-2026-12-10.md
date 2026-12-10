# Prioridades 1–3: dependencias, App Check y pruebas nocturnas

Fecha: 10 de diciembre de 2026 (Ciudad de México).
Base revisada: `0d7a40ced3ea1778961c8785fb7078c0bfa5b8f5` de `main`.
Entorno local: Node 22.21.1, npm 11.4.2 y Java 21.

## Cambios

Las actualizaciones de dependencias conservan los rangos declarados en ambos
`package.json`. Se regeneraron los archivos de bloqueo mediante
`npm audit fix --package-lock-only --ignore-scripts`, sin `--force` ni nuevas
excepciones de auditoría u overrides.

| Paquete | Raíz: antes → después | Functions: antes → después |
| --- | --- | --- |
| DOMPurify | 3.4.17 → 3.5.1 | No aplica |
| protobufjs | 7.6.5 → 7.6.6 | 7.6.5 → 7.6.6 |
| websocket-driver | 0.7.5 → 0.8.3 | 0.7.5 → 0.8.3 |
| websocket-extensions | 0.1.4 → 0.3.0 | 0.1.4 → 0.3.0 |
| ws | 8.21.2 → 8.23.2 | 8.21.1 → 8.23.2 |
| minimatch | Sin cambio | 11.0.9 → 11.0.12 |
| tar | 7.5.22 → 7.5.24 | No aplica |

`websocket-extensions` cambia como dependencia de `websocket-driver`.
La actualización compatible de `tar` no elimina su alerta pendiente.

La entrada HTTP de IA reutiliza `verifyAppCheckRequest` después de verificar
la identidad y antes de consultar documentos, reservar consumo o llamar al
modelo. El cliente existente ya envía `X-Firebase-AppCheck`. Las pruebas
comprueban rechazo de token ausente, inválido y del token de emulador en un
entorno de producción; también comprueban el recorrido con token válido.
No se modifica la política compartida ni se amplía su excepción para proyectos
demo.

Ambos trabajos nocturnos fijan Ubuntu 24.04, compatible con el Playwright
instalado. También se fija `validate` de CI en Ubuntu 24.04: el ejecutor
Ubuntu 26.04 se detenía con `Unable to locate package ripgrep` antes de
ejecutar las comprobaciones de código. El trabajo de navegador conserva informes, capturas y trazas
disponibles incluso si falla. Se añade una prueba contra la API de IA en
emuladores con identidad real de prueba, sin llamar al proveedor del modelo.

## Validación local

| Comprobación | Resultado |
| --- | --- |
| Instalación limpia, raíz y Functions | Correcta con `npm ci` |
| Auditoría de producción, raíz y Functions | 0 vulnerabilidades en ambas |
| Auditoría completa, raíz | 1 paquete con severidad alta: `tar`, de desarrollo |
| Auditoría completa, Functions | 0 vulnerabilidades |
| Lint y typecheck | Aprobados |
| Pruebas unitarias | 185 aprobadas, 0 fallidas |
| Pruebas de Functions | 157 aprobadas, 0 fallidas |
| Reglas Firestore/Storage en emuladores | 113 aprobadas, 0 fallidas |
| Compilación para emuladores y presupuesto de tamaño | Aprobados |
| Validación de arquitectura | Aprobada; índices remotos sin consultar |
| Recorrido completo con navegador y Functions | Bloqueado en este entorno; no se considera aprobado |

La primera ejecución de reglas tuvo seis rechazos de Storage. Se repitió
retirando los proxies únicamente del proceso de prueba local y aprobaron las
113 comprobaciones. No se cambiaron reglas ni expectativas para obtener ese
resultado.

El recorrido del navegador requiere que Firebase Functions abra un socket Unix
temporal. Este entorno rechaza esa operación con
`listen EPERM: operation not permitted /tmp/fire_emu_*.sock`. Esto impide
validar aquí la API real con navegador; debe completarse en GitHub Actions
sobre Ubuntu 24.04. Las pruebas locales del manejador utilizan dobles para
App Check y el proveedor; no acreditan una llamada real a Gemini.

## Pendiente de la prioridad 1

`tar` sigue señalado en las herramientas de desarrollo. Firebase CLI 15.39.0,
consultado durante esta revisión, todavía declara `tar ^7.5.21`; el proyecto
mantiene la versión ya instalada de Firebase CLI. `node-gyp` también depende
de la rama 7 en el bloqueo actual.

Las correcciones oficiales requieren la rama 8. Su versión mayor elimina
callbacks, streams de Node y la opción `sync`, por lo que imponerla mediante
un override no es una actualización compatible de esos consumidores. No se
ha aplicado ese reemplazo ni se ha ocultado el aviso.

Fuentes oficiales:

- [Aviso de websocket-driver](https://github.com/advisories/GHSA-v36f-rjg3-3v46).
- [Aviso de ws](https://github.com/advisories/GHSA-37g9-w4hg-h9qr).
- [Aviso de DOMPurify](https://github.com/advisories/GHSA-hrxw-jjj6-2g2j).
- [Aviso de tar](https://github.com/advisories/GHSA-7c32-79xj-j3jp).
- [Cambios incompatibles de tar 8](https://github.com/isaacs/node-tar/releases/tag/v8.0.0).

## Alcance pendiente

Las prioridades 4–9 de la auditoría siguen pendientes. Esta propuesta no
despliega servicios, no modifica datos de empresas y no valida la configuración
de producción ni del entorno staging.
