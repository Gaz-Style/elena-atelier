export interface BitacoraChapter {
  id: number;
  roman: string;
  title: string;
  subtitle: string;
  themeLabel: string;
  referentName: string;
  referentRole: string;
  epigraph: string;
  epigraphAuthor: string;
  story: string;
  mainQuestion: string;
  placeholder: string;
  guidingHints: string[];
  mentorFocus: string;
}

export const BITACORA_CHAPTERS: BitacoraChapter[] = [
  {
    id: 1,
    roman: 'I',
    title: 'El Primer Prototipo',
    subtitle: 'Habitar la libertad y diseñar tu propio orden',
    themeLabel: 'Autogestión & Ritmo de Taller',
    referentName: 'Charles & Ray Eames · Dieter Rams',
    referentRole: 'Maestros del Diseño de Objetos',
    epigraph:
      '«Los detalles no son los detalles. Los detalles hacen el diseño.»',
    epigraphAuthor: 'Charles Eames',
    story:
      'Cuando Charles y Ray Eames diseñaron sus sillas icónicas, no partieron de un manual rígido: hicieron cientos de prototipos defectuosos en su taller solo para observar cómo se comportaba el material en el mundo real. Tu primer mes en el atelier —sin una lista estricta de instrucciones— fue exactamente eso: tu Prototipo 0. Sirvió para descubrir qué partes del día te nacen con naturalidad y dónde la falta de estructura te genera ruido o cansancio.',
    mainQuestion:
      'Mirando este primer mes como si observaras un objeto en proceso de diseño: ¿qué momentos del trabajo en el atelier te hicieron sentir cómoda o en flujo, y en qué momentos sentiste que te faltaba orden, claridad o una pauta?',
    placeholder:
      'Escribe con total libertad... por ejemplo, qué tareas disfrutaste, en qué momentos del día te sentiste más perdida o con demasiadas cosas a la vez.',
    guidingHints: [
      'No hay respuestas correctas ni incorrectas.',
      'Piensa en tus mañanas, la recepción, el sistema o los tiempos muertos.',
    ],
    mentorFocus:
      'Ayudar a Julieta a ver que la falta de estructura inicial no es un defecto personal sino materia prima para diseñar su propia rutina diaria (checklists simples de apertura/cierre, bloques de foco). Conectar con el pensamiento de diseño de objetos: iterar un sistema hasta que reduzca la fricción.',
  },
  {
    id: 2,
    roman: 'II',
    title: 'La Grieta Dorada',
    subtitle: 'Qué hacemos cuando algo se rompe o sale mal',
    themeLabel: 'Transparencia Radical & Confianza',
    referentName: 'Ed Catmull (Pixar) · Filosofía Kintsugi',
    referentRole: 'Liderazgo Creativo & Estética Japonesa',
    epigraph:
      '«Los errores no son un mal necesario; no son malos en absoluto. Son una consecuencia inevitable de hacer algo nuevo.»',
    epigraphAuthor: 'Ed Catmull, cofundador de Pixar',
    story:
      'En Japón existe un arte llamado Kintsugi: cuando una pieza de cerámica se rompe, no se esconde ni se disimula; se repara con laca y polvo de oro, dejando la unión a la vista porque forma parte de su historia. En Pixar, Ed Catmull descubrió que el mayor peligro de un taller creativo nunca es equivocarse —romper una herramienta, olvidar un dato, cometer un descuido—, sino el silencio que nace del miedo a decepcionar. Un problema avisado a tiempo se repara en minutos; un problema callado pesa el doble en tu cabeza y debilita la confianza del equipo.',
    mainQuestion:
      'En cualquier primer trabajo ocurren accidentes, descuidos o cosas que se rompen o no salen como esperábamos. Cuando algo así pasa, ¿qué es lo primero que sientes por dentro y qué te frena —o te ayuda— a contarlo altiro en vez de guardártelo?',
    placeholder:
      'Piensa con honestidad en qué pasa por tu mente cuando algo se daña o sale mal: ¿miedo a quedar mal, vergüenza, ganas de resolverlo sola sin molestar...?',
    guidingHints: [
      'Recuerda la diferencia entre culpa ("hice algo malo") y responsabilidad ("qué hago ahora para cuidarlo").',
      'Puedes hablar de alguna situación real de este mes si te nace, o de cómo sueles reaccionar en general.',
    ],
    mentorFocus:
      'Distinguir con mucha calidez entre CULPA (que paraliza y esconde) y RESPONSABILIDAD (que avisa a tiempo y propone solución). JAMÁS acusarla ni mencionar incidentes específicos que ella no haya nombrado; darle una fórmula práctica para comunicar malas noticias con madurez y sin miedo ("Pasó X, ya revisé Y, ¿cómo prefieres que lo resolvamos?").',
  },
  {
    id: 3,
    roman: 'III',
    title: 'Escuchar en Medio de la Tormenta',
    subtitle: 'Sostener la calma cuando un cliente está tenso o molesto',
    themeLabel: 'Inteligencia Emocional & Trato al Cliente',
    referentName: 'Jony Ive · Gabrielle Chanel',
    referentRole: 'Diseño Centrado en la Persona & Alta Costura',
    epigraph:
      '«La gente no se enoja contigo; casi siempre está expresando el miedo a que algo que le importa no salga bien.»',
    epigraphAuthor: 'Principio de hospitalidad de atelier',
    story:
      'Quien recibe a las personas en un atelier ocupa uno de los lugares más delicados y valiosos del taller: es el primer rostro humano que encuentran. A veces llega alguien apurado, ansioso por un evento cercano o molesto por un atraso. Incluso grandes creadores como Jony Ive o Gabrielle Chanel entendieron que detrás de un cliente exigente casi siempre hay vulnerabilidad o prisa, no un ataque personal. Sostener esa situación no significa aguantar malos tratos ni tener todas las respuestas en el segundo: significa respirar, validar lo que siente y saber cuándo decir con serenidad «déjame revisarlo con el equipo para darte una respuesta exacta».',
    mainQuestion:
      'Piensa en el momento más incómodo o difícil que te tocó vivir con algún cliente este mes. ¿Qué sentiste en ese instante, cómo reaccionaste y qué te habría gustado saber o tener a mano para sentirte más segura?',
    placeholder:
      'Cuéntame cómo lo viviste desde adentro... si te bloqueaste, si sentiste presión por resolverlo sola, si te dio nervios dar una respuesta equivocada.',
    guidingHints: [
      'A los 20 años, enfrentarse por primera vez a un cliente molesto intimida a cualquiera.',
      'Piensa qué frase "salvavidas" te daría paz la próxima vez.',
    ],
    mentorFocus:
      'Normalizar que a los 20 años en el primer trabajo uno se bloquee ante clientes tensos. Enseñarle la técnica de 3 pasos (No tomarlo personal → Validar emoción sin prometer lo imposible → Escalar o pausar con elegancia). Reforzar que pedir respaldo al equipo es señal de profesionalismo, no de debilidad.',
  },
  {
    id: 4,
    roman: 'IV',
    title: 'Liderar es Cuidar el Espacio',
    subtitle: 'Desarmar el mito del jefe perfecto y construir tu propia voz',
    themeLabel: 'Liderazgo Humano & Confianza',
    referentName: 'Neri Oxman · Hayao Miyazaki',
    referentRole: 'Arquitectura de Materiales & Dirección de Estudio',
    epigraph:
      '«El verdadero liderazgo no consiste en saber hacerlo todo mejor que los demás, sino en crear las condiciones para que cada persona pueda hacer su mejor obra.»',
    epigraphAuthor: 'Inspirado en la dirección de talleres creativos',
    story:
      'A veces cuesta imaginarse "liderando un equipo" cuando uno es joven, porque asociamos liderar con mandar, subir la voz o saber todas las respuestas técnicas. Pero en los talleres creativos más admirados del mundo —como el estudio de Neri Oxman o Studio Ghibli de Hayao Miyazaki—, liderar es algo mucho más cercano al diseño: es observar el ritmo de las personas, anticipar qué necesitan para trabajar bien, comunicar con claridad sin asumir que el otro adivina, y cuidar tanto a las clientas como al equipo interno. Y esa autoridad serena no se impone: se entrena todos los días en gestos pequeños.',
    mainQuestion:
      'Si te imaginas liderando tu propio estudio o guiando a un equipo dentro de unos años: ¿qué cualidades admiras en un buen líder y cuál sientes que es el primer músculo pequeño que te gustaría empezar a entrenar aquí en el atelier?',
    placeholder:
      'Puede ser comunicar más claro, tomar iniciativa sin esperar que te pidan todo, poner límites amables, llevar mejor el registro diario...',
    guidingHints: [
      'Conecta con el tipo de estudio, proyecto o equipo que sueñas liderar en el futuro.',
      'La confianza no aparece antes de actuar; aparece después de dar pequeños pasos.',
    ],
    mentorFocus:
      'Conectar su sensibilidad estética/creativa (Diseño de Objetos, arte, literatura) con su estilo propio de liderazgo: no tiene que volverse "dura" o "mandona" para liderar; puede ejercer un liderazgo observador, claro, confiable y cálido. Validar una fortaleza real que ya muestra y proponer 1 hábito concreto entrenable.',
  },
  {
    id: 5,
    roman: 'V',
    title: 'Manifiesto hacia los 21',
    subtitle: 'Tus propios acuerdos para el segundo mes (y para la vida)',
    themeLabel: 'Síntesis & Compromisos Propios',
    referentName: 'Rainer Maria Rilke · Antoine de Saint-Exupéry',
    referentRole: 'Literatura & Sabiduría Creativa',
    epigraph:
      '«Ten paciencia con todo lo que no está resuelto en tu corazón, e intenta amar las preguntas mismas como habitaciones cerradas o libros escritos en una lengua muy extraña.»',
    epigraphAuthor: 'Rainer Maria Rilke, Cartas a un joven poeta',
    story:
      'En pocos días cumples 21 años. Saint-Exupéry decía que en el diseño —y en la vida— la perfección no se alcanza cuando ya no hay nada más que agregar, sino cuando ya no queda nada innecesario por quitar. Cerrar este primer mes no se trata de exigirte ser perfecta mañana, sino de elegir con calma 3 hábitos concretos, tuyos, realistas, que te hagan sentir cada semana más tranquila, más segura y más dueña de tu trabajo.',
    mainQuestion:
      'Para tu segundo mes en el atelier —y entrando a tus 21 años—, ¿qué 3 acuerdos simples te gustaría hacer contigo misma (por ejemplo: cómo organizarte al empezar el día, cómo avisar cuando algo sale mal, o qué apoyo pedir cuando una situación te supera)?',
    placeholder:
      '1. ...\n2. ...\n3. ...',
    guidingHints: [
      'Que sean acuerdos reales y amables contigo misma, no promesas imposibles.',
      'También puedes escribir qué necesitarías de tu equipo (o de tu papá) para sentirte más acompañada.',
    ],
    mentorFocus:
      'Celebrar su honestidad, madurez y sensibilidad a puertas de sus 21 años. Refinar sus 3 acuerdos en un lenguaje claro, luminoso y accionable que ella sienta 100% propio.',
  },
];
