# FreelanceVet: guía para trabajar en este repositorio

App web instalable (PWA) para una médica veterinaria que trabaja **a boleta en varias clínicas** en Chile.
Se usa en su teléfono Android, su iPad y su computador. El 19-12-2026 creó su cuenta en el computador (app instalada desde Edge), que por ahora es su dispositivo principal. Todo funciona en el dispositivo, cifrado, sin servidor.
Se publica en **https://isgrom1.github.io/FreelanceVet/** (GitHub Pages; el repositorio debe ser público).

Nació como copia de DaniVet (app para atención a domicilio, repositorio `isgrom1/DaniVet`), pero es **otra app**:
datos, nombre e identificadores internos separados. No mezclar cambios entre ambos repositorios.

## Cómo se pide y se publica un cambio

Isaac (dueño del repositorio) pide los cambios en lenguaje natural, a veces reenviando sugerencias de la usuaria.

1. Trabajar en la rama `main`: es la rama principal; hacer push a ella publica.
2. Implementar respetando las reglas de abajo. Si el pedido es ambiguo o afecta datos clínicos, preguntar antes.
3. Si el cambio es visible: subir la versión (`npm version patch|minor --no-git-tag-version`) y agregar **arriba** en
   `src/changelog.ts` una entrada con frases cortas, en español y sin tecnicismos. Una prueba exige que la primera
   entrada coincida con la versión de `package.json`.
4. Verificar: `npm run typecheck && npm test && npm run build && npm run test:e2e`.
5. Commit en español y push. Confirmar que el flujo **Pruebas y publicación** (`.github/workflows/publicar.yml`) termine en verde.

## Reglas que no se rompen

- **Clínica:** nunca completar valores normales por defecto; nunca copiar examen, diagnóstico ni tratamiento entre consultas;
  la calculadora calcula y verifica unidades pero **no sugiere dosis**; una consulta finalizada solo cambia por enmienda con
  motivo; los recordatorios solo usan fechas registradas.
- **Seguridad y privacidad:** sin claves ni contraseñas en el código; sin scripts ni fuentes externas (CSP en `vite.config.ts`);
  sin datos clínicos en notificaciones ni mensajes que salen de la app; la exportación abierta exige contraseña.
- **Excepciones externas autorizadas por Isaac** (todas en la CSP de `vite.config.ts`; no ampliarlas sin autorización):
  - Lectura opcional de informes con IA (`api.anthropic.com`): desactivada por defecto, clave propia, solo la foto o PDF elegido.
  - Mapa y rutas (18-12-2026): mapas de OpenStreetMap (`tile.openstreetmap.org`) y búsqueda de direcciones de **clínicas y del
    domicilio de la profesional** en Nominatim (`nominatim.openstreetmap.org`). Nunca enviar datos de pacientes ni tutores.
    El orden de visitas y las distancias se calculan en el dispositivo; el tráfico real lo da Google Maps/Waze al abrir la ruta.
- **Identificadores internos `freelancevet`** (base IndexedDB, prefijos de cifrado, formato `freelancevet-backup`, canal
  `freelancevet-data`): no cambiarlos, dejarían ilegibles los datos y respaldos. El nombre visible sale de `APP_NAME` en `vite.config.ts`.
- **Forma de los datos:** si un esquema cambia de forma incompatible, subir `DATA_VERSION` y agregar la migración en
  `src/data/migrations.ts`, con su prueba. Los campos opcionales y las tablas nuevas no la necesitan.
- **Interfaz:** español de Chile y tuteo; funciona en teléfono Android, iPad y computador; botones de al menos 44 px; cada campo
  con etiqueta asociada (las pruebas E2E la usan).
- **Pruebas E2E:** rutas relativas (`./`, `./#/…`) para que funcionen en `/` y bajo `/FreelanceVet/`.
- **Sin autorización explícita de Isaac:** no integrar pagos, no contratar servicios y no cambiar la visibilidad del repositorio.

## Mapa rápido del código

- `src/data/`: modelo (`schema.ts`), relaciones, repositorio cifrado (`repo.ts`), sesión y bóveda, migraciones.
- `src/features/clinics/`: clínicas (fichas, pacientes por clínica, visitas, cobro del mes por atención con retención de boleta en `fees.ts`).
- `src/features/routes/`: planificador del día (orden de visitas, distancias, mapa) y cálculo de rutas.
- `src/features/<módulo>/`: resto de las pantallas heredadas (agenda, consultations, patients, exams, finance, settings…).
- `src/lib/`, `src/pdf/`, `src/changelog.ts`, `e2e/`: igual que en DaniVet.

## Pendiente (acordado con Isaac)

- Pruebas E2E: corren con iPhone emulado (heredado); agregar Android, iPad y computador. `e2e/clinics.spec.ts` cubre clínicas, rutas y cobro.
  En este entorno, `PW_CHROMIUM_PATH=/opt/pw-browsers/chromium` si Playwright no encuentra su navegador.

- Etapa 2 (Isaac la autorizó el 19-12-2026): sincronización cifrada con Google Drive (`src/features/sync/`). Código listo y probado
  (`sync.test.ts`, `e2e/drive-sync.spec.ts` con Google simulado); activada en 0.4.0 con el ID de cliente OAuth del proyecto de Google Cloud «FreelanceVet» de Isaac
  (`GOOGLE_CLIENT_ID` en `src/features/sync/config.ts`). Google está en producción desde el 19-12-2026
  (permiso no sensible `drive.file`, sin verificación; puede mostrarse el aviso "Google no verificó esta app"). Página pública de
  privacidad: `public/privacidad.html` (excluida del fallback del service worker); si cambia lo que la app envía o pide, actualizarla.
  No subir logo en "Información de la marca" (obliga a verificar). Nunca guardar el secreto del cliente.
  Funcionamiento: permiso `drive.file` por redirección (flujo implícito, permiso de 1 hora en `sessionStorage`; la URI de
  redirección registrada en Google Cloud es `https://isgrom1.github.io/FreelanceVet/`); archivo `freelancevet-sincronizacion.bin`
  (gzip con la cabecera de la bóveda y los registros sellados, como un respaldo) en la carpeta «FreelanceVet (datos cifrados)»;
  combina por registro (gana `updatedAt` más reciente; las eliminaciones quedan en `syncTombstones` un año); los adjuntos suben
  como archivos cifrados aparte; un dispositivo nuevo entra con *Restaurar desde un respaldo › Traer desde Google Drive* y la
  contraseña. Al abrir la app pasa por Google en silencio (`prompt=none`) si hay sincronización activa. CSP: `https://www.googleapis.com`.
  Pendiente: probarlo en el iPad (app instalada, redirección fuera de la app) y en Android.
- Etapa 3: resumen diario de correos con Google Apps Script en la cuenta de la usuaria, sin IA y de solo lectura: hecho en `docs/resumen-correos/` (19-12-2026). Instalado en su cuenta el 19-12-2026 por Isaac (Asistencia rápida): ejecución correcta y activador diario `resumenDiario` creado; falta revisar el contenido del primer resumen real.
- Pendientes del correo (2.1.0, prueba autorizada por Isaac el 19-12-2026, primero con la cuenta de Pauli): `src/features/mail/`.
  La app lee Gmail con el permiso restringido `gmail.readonly` (solo lectura), con un permiso aparte del de Drive (`<id>-mail-token`
  en `sessionStorage`; nunca reemplaza al de Drive). Usa `https://www.googleapis.com/gmail/v1` (mismo dominio de la CSP). Detección sin IA
  en el dispositivo (`detect.ts`, igual que el script de la etapa 3). **Lo leído no se guarda** (ni IndexedDB, ni Drive, ni respaldos) ni se
  envía a nadie; `e2e/mail.spec.ts` lo comprueba. Nunca pedir permisos de envío o modificación de Gmail.
  Límite de Google sin verificar: 100 personas en total y aviso "Google no verificó esta app". Para pasar de 100: verificación de
  permisos restringidos (gratis) y, si Google no acepta la exención por procesar todo en el dispositivo, auditoría CASA anual
  (≈ US$500–900 la básica); pagarla necesita autorización de Isaac.
- Varios montos por clínica (0.3.0): `clinics.rates` (el primero es el habitual y se copia en `feePerConsultationCLP`); cada consulta puede guardar `clinicRateId`, que es dato de cobro y puede cambiarse en una consulta finalizada sin enmienda (excepción en `guardLocked`). Idea de una amiga anestesista de Isaac.
- Imagenología fase 1 (2.2.0, `src/features/imaging/`, propuesta en `docs/especialidades.md`): tabla `imagingStudies` (estudio por
  paciente con modalidad, secciones, medidas, conclusión, adendas); plantillas en `templates.ts` solo con nombres y unidades,
  **nunca valores normales**; frases frecuentes por sección en `settings.imagingPhrases`; un informe finalizado solo cambia con
  adendas (excepción en `guardLocked`, igual que `clinicRateId`); los estudios finalizados con clínica cuentan en `fees.ts`.
  Mesa de trabajo (2.9.0, idea tomada de la página pública de raxusvet, sin copiar código): campos opcionales `folio` (correlativo
  IM-0001; puede repetirse si dos equipos crean estudios sin sincronizar), `priority`, `dueDate`, `stage` (solicitud, en proceso,
  rechazado, cancelado; finalizado = entregado), `projections` (radiografía) y `pdfExclude` (imágenes fuera del PDF, solo en borrador).
  La versión del PDF es 1 + número de adendas. Rechazados y cancelados no cuentan en el cobro. Sin portal para clínicas ni correo
  automático: necesitarían servidor y autorización de Isaac.
  Fase 2 (DICOM): en pausa por decisión de Isaac (20-12-2026) hasta que un ecografista tome el área; no empezarla antes.
- Odontología, Comportamiento y Exóticos (2.8.0, `src/features/dental|behavior|exotics/`): tablas `dentalCharts` (odontograma
  Triadan, hallazgos y estadio periodontal 0-4 por pieza que elige ella; cada odontograma nuevo parte vacío), `behaviorIncidents`
  y `husbandryLogs` (sin rangos por especie). Solo conteos y series; nunca diagnosticar.
- Neurología, Oncología y Traumatología (2.7.0, `src/features/neuro|onco|ortho/`): tablas `seizures`, `tumorMeasures`,
  `oncoCycles` (efectos adversos con grado 1-5 que elige ella) y `orthoExams` (goniometría y escalas con nombre y puntaje).
  Solo cálculos (crisis por mes, % de cambio del diámetro mayor, rango de movimiento); nunca clasificar la respuesta.
- Oftalmología y Endocrinología (2.6.0, `src/features/eye/`, `src/features/endo/`): tablas `eyeExams` (OD/OI con Schirmer,
  PIO y fluoresceína) y `glucoseCurves` (valores con hora; insulina como texto de ella). Solo cálculos simples (más bajo,
  más alto, promedio); sin interpretar ni sugerir dosis.
- Anestesia (2.5.0, `src/features/anesthesia/`): tabla `anesthesiaRecords` (lista de chequeo propia, ASA que elige ella,
  fármacos con dosis en texto escrito por ella, signos con hora «HH:MM», hitos y eventos, recuperación). Abierta → finalizada
  con adendas (misma excepción en `guardLocked` que imagenología); las finalizadas con clínica cuentan en `fees.ts`.
  Temporizador sin notificaciones (solo vibración) y bloqueo de pantalla con Wake Lock si el navegador lo permite. PDF en
  `anesthesiaPdf`. Nunca calcular ni sugerir dosis.
- Dermatología (2.4.0, `src/features/derm/`): tabla `dermExams` (zonas propias de la app con lesiones e intensidad 1-3,
  picazón del tutor 0-10, escalas solo con nombre y puntaje); fotos en `attachments` con `dermExamId` y `dermZone` para
  compararlas con el control anterior. Cada control parte vacío (el anterior solo se muestra como referencia).
- Cardiología (2.3.0, `src/features/cardio/`): tablas `cardioStages` (etapa ACVIM y objetivo de frecuencia respiratoria que
  fija ella; nada se copia de la evaluación anterior), `bloodPressures` (lecturas sistólicas y promedio calculado, sin clasificar)
  y `respRates` (contadas en la clínica con el contador o informadas por el tutor). La presión también se ve con Nefrología y la
  sección de estudios de imagen con Cardiología (parte en ecocardiografía).
- Nefrología (0.2.0, `src/features/nephro/`): la profesional registra la etapa IRIS (tabla `renalStages`); la app no la calcula
  porque los rangos IRIS cambian (revisión 2026 sin confirmar). Si ella pide cálculo automático, que confirme los rangos vigentes.
- Los documentos de `docs/` vienen de DaniVet y falta adaptarlos.
- Idea de Isaac para ofrecer la app a más profesionales (18-12-2026; aún no se implementa ni se planifica): una
  bienvenida con pantallas deslizables donde cada persona arma su perfil (profesión, por ejemplo médico veterinario
  o médico general; especialidad elegida de una lista; si atiende a domicilio o en clínicas), y la app muestra solo
  lo que le sirve. Permitiría juntar esta app y DaniVet en una sola. Es un cambio grande: conversarlo con Isaac antes.
  Cobrar o vender la app requiere su autorización explícita (ver reglas).

## Unificación con DaniVet (plan en `docs/plan-unificacion.md`)

- Identidad interna por instalación: `VITE_APP_ID` (`src/lib/identity.ts`): `freelancevet` aquí, `vetcasa` para DaniVet. No cambiarla.
- Perfil de trabajo (`settings.profile`, `src/features/profile/`): medicina general o especialidad, y a domicilio / en clínicas / ambas.
  Sin perfil guardado se usa el de la instalación (FreelanceVet: clínicas + nefrología), así nada cambia para cuentas existentes.
  Se pregunta al crear la cuenta y se cambia en Más › Mi forma de trabajar. Solo muestra u oculta herramientas; no borra datos.
- Etapas A, B y C publicadas en 0.5.0. Etapa D en 2.0.0: este código también se publica como DaniVet.
  - Compilar como DaniVet: `VITE_APP_ID=vetcasa VITE_APP_NAME=DApp npm run build`. `HOME_FIRST` (identity.ts) da sus textos y valores iniciales.
  - Servicios externos por instalación (`SERVICES_BY_APP` en `vite.config.ts`): DaniVet no tiene mapa ni Google Drive hasta que Isaac lo autorice.
  - Novedades: `src/changelog.ts` tiene las de ambas apps; `apps: ['freelancevet'|'vetcasa']` indica dónde se muestra cada entrada.
    Las dos comparten la versión de `package.json` (DaniVet venía de 1.4.0, por eso se saltó a 2.0.0).
  - Pruebas: `e2e/domicilio.spec.ts` es el flujo de DaniVet y corre con `E2E_APP_ID=vetcasa`; el flujo de publicación lo prueba en cada push.
  - El 19-12-2026 DaniVet se integró del todo aquí (decisión de Isaac): su dirección solo muestra un aviso con el enlace a
    FreelanceVet y ya no compila este código. Quien atiende a domicilio elige "Medicina general" y "A domicilio" al crear su cuenta.
- Pendiente: E (selector de contexto, vista semanal), F (piloto).
