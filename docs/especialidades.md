# Especialidades: investigación y propuesta (19-12-2026)

Pedido de Isaac: más especialidades, cada una con herramientas novedosas, y una sección completa de imagenología.
Antes de construir se revisaron apps, guías y estudios de otros países. Este documento es la base de cada etapa.

## Reglas que se mantienen en todas

- La profesional registra; la app ordena, grafica, compara y arma informes. **No diagnostica, no sugiere dosis y no
  rellena valores normales.** Las etapas o grados (IRIS, ACVIM, ASA, VCOG) los elige ella.
- **Escalas publicadas:** solo se incluye el texto de una escala si su licencia lo permite. Si no (por ejemplo, Glasgow
  CMPS, que se distribuye de forma comercial), la app guarda el **nombre de la escala y el puntaje** que ella aplicó.
- Cada especialidad se activa en *Mi forma de trabajar* y solo la ve quien la elige.
- Todo queda cifrado en el dispositivo, igual que el resto. Fotos y videos usan los adjuntos cifrados que ya existen
  (y se sincronizan con Drive).

## Lo que se encontró

**Imagenología.** No apareció ninguna herramienta en español para ecografistas independientes que emiten informes para
varias clínicas: la mayoría son sistemas de gestión de clínicas o asistentes con IA en inglés. Las guías ACVR/ECVDI
(2025) piden informes con estructura (datos del estudio, motivo, hallazgos, conclusión y recomendaciones) y aceptan
plantillas. El consenso de ecografía abdominal (2022) define las vistas, los videos y las medidas de un estudio completo.
En el navegador hay bibliotecas sin servidor para leer DICOM (`dicom-parser`, `dicom.ts`, `daikon`): se pueden
empaquetar en la app sin servicios externos.

**Anestesia.** Las guías ACVAA 2025 piden registrar los parámetros cada 5 a 10 minutos e incluir la recuperación. Las
apps (Vet Radar, Instinct, Plexi, PetPulse) tienen gráfico de signos, temporizador y PDF, y algunas calculan dosis
(eso no se hace aquí).

**Dermatología.** Hill's Atopy Index puntúa CADESI-4 (20 zonas, 3 tipos de lesión, 0 a 3) y muestra la evolución. Los
tutores usan la escala de picazón PVAS. Un estudio de 2026 (DOSAS) muestra que la opinión del tutor coincide solo en
parte con el examen.

**Cardiología.** Muchas apps registran la frecuencia respiratoria en reposo en casa (Cardalis, Dog Heart Log). La
Universidad de Missouri recomienda contar 15 segundos mientras duerme y multiplicar por 4, contra el objetivo que fija
el veterinario. No apareció ninguna app que siga las medidas de la ecocardiografía en el tiempo.

**Oncología.** VCOG-CTCAE v2 (2021) es la referencia para graduar los efectos adversos. Existen diarios de quimioterapia
para tutores (Liverpool) y una investigación que mide tumores con la cámara LiDAR del iPhone (Guelph).

**Neurología.** Diarios de crisis convulsivas con video y exportación al veterinario (RVC Pet Epilepsy Tracker, vCreate de
Glasgow).

**Traumatología y rehabilitación.** Cuestionarios del tutor (LOAD, CBPI), goniometría en cada control, video de la marcha
y un plan de ejercicios para la casa.

**Oftalmología.** Ficha con dos columnas (ojo derecho e izquierdo): Schirmer (mm/min), presión ocular (mmHg) y
fluoresceína, en ese orden (Schirmer antes de las gotas; presión antes de dilatar).

**Endocrinología.** Curvas de glucosa en casa con sensores FreeStyle Libre. Las guías AAHA 2026 para gatos diabéticos ya
no recomiendan curvas en la clínica como rutina.

**Dolor.** Feline Grimace Scale (Université de Montréal, app gratuita) y Glasgow CMPS (comercial, NewMetrica). Para
usarlas dentro de la app hay que pedir permiso por escrito.

**Odontología.** Odontogramas con íconos rápidos sobre la arcada (Pimbury) e imágenes ligadas a cada pieza.

**Comportamiento.** Diario de incidentes con video y desencadenantes; las guías AAHA indican qué historia tomar.

**Exóticos.** Las apps de cuidadores registran peso, temperatura, humedad y mudas; hay pocas para aves.

## Propuesta por especialidad

| Especialidad | Herramientas |
| --- | --- |
| **Imagenología** (sección completa) | Estudios por paciente (ecografía abdominal, ecocardiografía, radiografía, ocular, otro). Plantilla por tipo con secciones por órgano y frases propias; dictado. Campos de medidas vacíos (la app no pone normales) con gráfico entre estudios. Fotos y videos cifrados. Comparar con el estudio anterior lado a lado. Informe PDF con logo y firma para la clínica que derivó. Quién derivó y cobro por estudio, en las clínicas y el cobro mensual. Fase 2: abrir DICOM en el dispositivo y medir sobre la imagen. |
| **Cardiología** | Medidas de ecocardiografía y presión arterial con evolución. Etapa ACVIM que elige ella. Hoja para el tutor con el objetivo de frecuencia respiratoria (lo fija ella) y registro de lo que el tutor cuenta. |
| **Dermatología** | Mapa del cuerpo con las 20 zonas para marcar lesiones y su intensidad. Fotos de la misma zona comparadas en el tiempo. Picazón (0 a 10) informada por el tutor en cada control. |
| **Anestesia** | Lista de chequeo antes de anestesiar. Ficha: ASA que elige ella, temporizador que pide registrar cada 5 minutos, gráfico de signos, eventos, recuperación, PDF. Las dosis las escribe ella. |
| **Oncología** | Línea de tiempo del tratamiento. Medidas del tumor con gráfico. Efectos adversos por ciclo con el grado VCOG que elige ella. |
| **Neurología** | Diario de crisis (fecha, duración, tipo, video). Examen neurológico por plantilla. Gráfico de crisis por mes. |
| **Traumatología y rehabilitación** | Goniometría por articulación y control. Video de la marcha comparado en el tiempo. Puntaje del cuestionario que aplique (LOAD, CBPI). Plan de ejercicios para la casa en PDF. |
| **Oftalmología** | Ficha ojo derecho / izquierdo con Schirmer, presión y fluoresceína, con evolución y recordatorio del orden. |
| **Endocrinología** | Curvas de glucosa (en casa o en la clínica) ingresadas por ella, con gráfico. |
| **Odontología** | Odontograma de perro y gato (numeración Triadan) con hallazgos por pieza y fotos. |
| **Comportamiento** | Diario de incidentes con desencadenantes y videos. Plan de manejo en PDF. |
| **Exóticos y medicina felina** | Especies propias con sus rangos de referencia (los ingresa ella), peso con gráfico y registro de manejo. |

## Orden propuesto

1. Imagenología, fase 1 (sin DICOM). Hecho en 2.2.0.
2. Cardiología (hecho en 2.3.0), Dermatología (hecho en 2.4.0) y Anestesia (hecho en 2.5.0).
3. Oftalmología y Endocrinología (hecho en 2.6.0). Neurología, Oncología y Traumatología (hecho en 2.7.0). Odontología, Comportamiento y Exóticos (hecho en 2.8.0). Imagenología fase 2 (DICOM): en pausa hasta que un ecografista tome el área (Isaac, 20-12-2026). Lo que falte, idealmente validado con colegas de cada especialidad.

## Fuentes

- Imagenología: [consenso ACVR/ECVDI sobre informes (2025)](https://orbi.uliege.be/handle/2268/326108) ·
  [consenso de ecografía abdominal (AVMA)](https://avma.org/news/specialists-issue-consensus-statement-abdominal-ultrasound-dogs-cats) ·
  [plantilla CoVet](https://co.vet/post/veterinary-ultrasound-report-template/) ·
  [scribbleVet](https://intercom.help/scribblevet/en/articles/13432982-ultrasound-template) ·
  [Vet Report (Capterra)](https://www.capterra.com/p/235060/Vet-Report/) ·
  [dicom-parser](https://cornerstonejs.github.io/dicomParser) · [dicom.ts](https://www.npmjs.com/package/dicom.ts) ·
  [daikon](https://github.com/rii-mango/Daikon/) · [OHIF](https://docs.ohif.org/)
- Anestesia: [guías ACVAA 2025 (Instinct)](https://instinct.vet/blog/2025-acvaa-anesthesia-monitoring-guidelines-whats-new-and-how-ax-mode-helps-your-team-keep-up/) ·
  [Vet Radar](https://www.vetradar.com/anesthesia-monitoring) · [Plexi](https://plexi.netlify.app/features/ga-sheet) ·
  [PetPulse](https://apps.apple.com/us/app/petpulse/id6483002112)
- Dermatología: [Atopy Index](https://apps.apple.com/fi/app/atopy-index/id1274187979) ·
  [DOSAS (dvm360)](https://www.dvm360.com/view/new-owner-questionnaire-tracks-canine-atopic-dermatitis-signs-between-appointments)
- Cardiología: [Cardalis](https://apps.apple.com/us/app/id569166179) ·
  [monitoreo en casa (Missouri)](https://vhc.missouri.edu/small-animal-hospital/cardiology/at-home-monitoring-of-pets-with-heart-disease/)
- Oncología: [Pet Chemo App (Liverpool)](https://news.liverpool.ac.uk/2019/03/29/new-mobile-app-to-help-veterinary-oncologists-and-pet-owners/) ·
  [LiDAR (Guelph)](https://ovcclinicaltrials.uoguelph.ca/?p=3560) · [VCOG-CTCAE (PubMed)](https://pubmed.ncbi.nlm.nih.gov/33427378/)
- Neurología: [RVC Pet Epilepsy Tracker](https://apps.apple.com/gb/app/id992917809) ·
  [vCreate (Glasgow)](https://www.gla.ac.uk/schools/bohvm/sah/referralhospital/services/neurology/seizureclinic/vcreate/)
- Traumatología y rehabilitación: [LOAD (Elanco)](https://my.elanco.com/au/insights-centre/the-liverpool-osteoarthritis-in-dogs) ·
  [dolor crónico (AAHA)](https://aaha.org/?p=4026) · [rehabilitación (VIN)](https://vin.com/doc/?id=8896549)
- Oftalmología: [examen oftálmico (Merck)](https://www.merckvetmanual.com/eye-and-ear/ophthalmology/physical-examination-of-the-eye)
- Endocrinología: [guías AAHA 2026, gatos diabéticos](https://www.aaha.org/resources/2026-aaha-diabetes-management-guidelines-for-cats/section-13-glucose-monitoring/)
- Dolor: [Feline Grimace Scale](https://www.felinegrimacescale.com/app-landing-page) ·
  [escalas de dolor en gatos (WSAVA)](https://wsava.org/wp-content/uploads/2021/02/Acute-Pain-Scales_Cats.pdf)
- Odontología: [Pimbury Dental](https://apps.apple.com/us/app/pimbury-dental/id1060049498)
- Comportamiento: [manejo del comportamiento (AAHA)](https://aaha.org/aaha-guidelines/behavior-management/case-approach/)
- Exóticos: [LizardBox](https://play.google.com/store/apps/details?id=com.lizardbox) ·
  [Herpfiles](https://apps.apple.com/us/app/herpfiles/id6478984865)
