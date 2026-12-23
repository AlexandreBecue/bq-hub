import type { Exercise, DayWorkout } from '../types';

export interface WorkoutTemplateData {
  id: string;
  nom: string;
  type: 'Renfo' | 'Cardio' | 'Hybride' | 'Repos';
  description: string;
  workout: DayWorkout;
}

export const DEFAULT_EXERCISES: Exercise[] = [
  {
    "id": "rec-972172uij",
    "name": "Pompes classiques",
    "shortName": "Pompes",
    "type": "dynamic",
    "category": "push",
    "primaryMuscle": "pectoraux",
    "secondaryMuscles": ["triceps", "épaules"],
    "equipment": ["Poignées"],
    "notes": "Amplitude complète, gainage actif"
  },
  {
    "id": "rec-5zudx2y3p",
    "name": "Pompes déclinées",
    "shortName": "Pompes",
    "type": "dynamic",
    "category": "push",
    "primaryMuscle": "pectoraux",
    "secondaryMuscles": ["triceps", "épaules"],
    "equipment": ["Poignées", "Banc"],
    "notes": "Charge plus importante sur le haut des pecs"
  },
  {
    "id": "rec-6io0ibyd0",
    "name": "Pompes serrées",
    "shortName": "Pompes",
    "type": "dynamic",
    "category": "push",
    "primaryMuscle": "triceps",
    "secondaryMuscles": ["pectoraux", "épaules"],
    "equipment": ["Poignées"],
    "notes": "Coudes près du corps"
  },
  {
    "id": "rec-vy6u9hxl6",
    "name": "Pompe large statique",
    "shortName": "Pompe",
    "type": "static",
    "category": "push",
    "primaryMuscle": "pectoraux",
    "secondaryMuscles": ["épaules"],
    "equipment": ["Poignées"],
    "notes": "Bras écartés, position basse"
  },
  {
    "id": "rec-8iyra0jx2",
    "name": "Dips",
    "shortName": "Dips",
    "type": "dynamic",
    "category": "push",
    "primaryMuscle": "triceps",
    "secondaryMuscles": ["pectoraux", "épaules"],
    "equipment": ["Banc"],
    "notes": "Épaules basses, descente contrôlée"
  },
  {
    "id": "rec-47facvgch",
    "name": "Squats classiques",
    "shortName": "Squats",
    "type": "dynamic",
    "category": "legs",
    "primaryMuscle": "quadriceps",
    "secondaryMuscles": ["fessiers", "ischios"],
    "equipment": [],
    "notes": "Dos droit, poussée par les talons"
  },
  {
    "id": "rec-ngbr3onfp",
    "name": "Squats sumo",
    "shortName": "Squats",
    "type": "dynamic",
    "category": "legs",
    "primaryMuscle": "adducteurs",
    "secondaryMuscles": ["quadriceps", "fessiers"],
    "equipment": ["Tapis"],
    "notes": "Pieds très ouverts"
  },
  {
    "id": "rec-8q0aersjz",
    "name": "Squats sautés",
    "shortName": "Squats",
    "type": "dynamic",
    "category": "legs",
    "primaryMuscle": "quadriceps",
    "secondaryMuscles": ["fessiers", "mollets"],
    "equipment": [],
    "notes": "Réception souple"
  },
  {
    "id": "rec-1nkdej4g3",
    "name": "Fentes alternées",
    "shortName": "Fentes",
    "type": "dynamic",
    "category": "legs",
    "primaryMuscle": "quadriceps",
    "secondaryMuscles": ["fessiers", "ischios"],
    "equipment": [],
    "notes": "Buste droit"
  },
  {
    "id": "rec-pmfy666h2",
    "name": "Chaise",
    "shortName": "Chaise",
    "type": "static",
    "category": "legs",
    "primaryMuscle": "quadriceps",
    "secondaryMuscles": ["fessiers"],
    "equipment": ["Mur"],
    "notes": "Cuisses parallèles au sol"
  },
  {
    "id": "rec-a8w91ilxm",
    "name": "Mollets",
    "shortName": "Mollets",
    "type": "dynamic",
    "category": "legs",
    "primaryMuscle": "mollets",
    "secondaryMuscles": [],
    "equipment": [],
    "notes": "Montée lente, descente contrôlée"
  },
  {
    "id": "rec-5d0xmj6s0",
    "name": "Rowing sous table",
    "shortName": "Rowing",
    "type": "dynamic",
    "category": "pull",
    "primaryMuscle": "dos",
    "secondaryMuscles": ["biceps", "trapezes"],
    "equipment": ["Table"],
    "notes": "Poitrine vers la table"
  },
  {
    "id": "rec-jvnf3wy84",
    "name": "Rowing maintenu",
    "shortName": "Rowing",
    "type": "static",
    "category": "pull",
    "primaryMuscle": "dos",
    "secondaryMuscles": ["biceps", "trapezes"],
    "equipment": ["Table"],
    "notes": "Maintien menton proche de la table"
  },
  {
    "id": "rec-gsu0fsrix",
    "name": "Haussements d'épaules",
    "shortName": "Shrugs",
    "type": "dynamic",
    "category": "pull",
    "primaryMuscle": "trapezes",
    "secondaryMuscles": [],
    "equipment": [],
    "notes": "Épaules vers le haut et l'arrière"
  },
  {
    "id": "rec-s3pz6qqup",
    "name": "Crunchs déclinés",
    "shortName": "Crunchs",
    "type": "dynamic",
    "category": "core",
    "primaryMuscle": "abdos",
    "secondaryMuscles": [],
    "equipment": ["Banc"],
    "notes": "Bas du dos collé"
  },
  {
    "id": "rec-3j8kop6wf",
    "name": "Crunchs obliques",
    "shortName": "Crunchs",
    "type": "dynamic",
    "category": "core",
    "primaryMuscle": "obliques",
    "secondaryMuscles": ["abdos"],
    "equipment": ["Banc"],
    "notes": "Alternance gauche / droite"
  },
  {
    "id": "rec-45xzv61kc",
    "name": "Abductions de hanche en planche latérale",
    "shortName": "Planche",
    "type": "dynamic",
    "category": "core",
    "primaryMuscle": "abducteurs_hanche",
    "secondaryMuscles": ["obliques", "fessiers"],
    "equipment": ["Tapis"],
    "notes": "Bassin stable, jambe supérieure contrôlée"
  },
  {
    "id": "rec-8jn0o1ctc",
    "name": "Crunchs inverses",
    "shortName": "Crunchs",
    "type": "dynamic",
    "category": "core",
    "primaryMuscle": "abdos",
    "secondaryMuscles": [],
    "equipment": ["Banc"],
    "notes": "Bassin rétroversé"
  },
  {
    "id": "rec-93oenno2e",
    "name": "Planche",
    "shortName": "Planche",
    "type": "static",
    "category": "core",
    "primaryMuscle": "abdos",
    "secondaryMuscles": ["lombaires"],
    "equipment": ["Tapis"],
    "notes": "Alignement tête-bassin-talons"
  },
  {
    "id": "rec-3qqe1s533",
    "name": "Planche latérale",
    "shortName": "Planche",
    "type": "static",
    "category": "core",
    "primaryMuscle": "obliques",
    "secondaryMuscles": ["abdos"],
    "equipment": ["Tapis"],
    "notes": "Bassin gainé"
  },
  {
    "id": "rec-tvwzrmnja",
    "name": "Gainage sur banc",
    "shortName": "Gainage",
    "type": "static",
    "category": "core",
    "primaryMuscle": "abdos",
    "secondaryMuscles": ["lombaires"],
    "equipment": ["Banc"],
    "notes": "Jambes dans le vide"
  },
  {
    "id": "rec-lrp9i5pd1",
    "name": "Hip thrust",
    "shortName": "Hip thrust",
    "type": "dynamic",
    "category": "core",
    "primaryMuscle": "fessiers",
    "secondaryMuscles": ["lombaires"],
    "equipment": ["Banc"],
    "notes": "Extension complète des hanches"
  },
  {
    "id": "rec-dok63hb5f",
    "name": "Bird dog",
    "shortName": "Bird dog",
    "type": "dynamic",
    "category": "core",
    "primaryMuscle": "lombaires",
    "secondaryMuscles": ["abdos"],
    "equipment": ["Tapis"],
    "notes": "Contrôle et stabilité"
  },
  {
    "id": "rec-zgma4lgi4",
    "name": "Dead bug",
    "shortName": "Dead bug",
    "type": "dynamic",
    "category": "core",
    "primaryMuscle": "abdos",
    "secondaryMuscles": ["lombaires"],
    "equipment": ["Tapis"],
    "notes": "Bas du dos collé"
  },
  {
    "id": "rec-t0hngajzh",
    "name": "Superman",
    "shortName": "Superman",
    "type": "dynamic",
    "category": "core",
    "primaryMuscle": "lombaires",
    "secondaryMuscles": ["fessiers"],
    "equipment": ["Tapis"],
    "notes": "Bras et jambes décollés"
  },
  {
    "id": "rec-ps0e9wbci",
    "name": "Superman maintenu",
    "shortName": "Superman",
    "type": "static",
    "category": "core",
    "primaryMuscle": "lombaires",
    "secondaryMuscles": ["fessiers"],
    "equipment": ["Tapis"],
    "notes": "Bras et jambes décollés"
  },
  {
    "id": "rec-g8elb1fa0",
    "name": "Hollow body",
    "shortName": "Hollow body",
    "type": "dynamic",
    "category": "core",
    "primaryMuscle": "abdos",
    "secondaryMuscles": ["lombaires"],
    "equipment": ["Tapis"],
    "notes": "Position banane, bas du dos collé"
  },
  {
    "id": "rec-cjal09c8y",
    "name": "Hollow body",
    "shortName": "Hollow body maintenu",
    "type": "static",
    "category": "core",
    "primaryMuscle": "abdos",
    "secondaryMuscles": ["lombaires"],
    "equipment": ["Tapis"],
    "notes": "Position banane, bas du dos collé"
  },
  {
    "id": "rec-wb70aenig",
    "name": "Course à pied",
    "shortName": "Course",
    "type": "cardio",
    "category": "cardio",
    "primaryMuscle": "coeur",
    "secondaryMuscles": ["jambes"],
    "equipment": [],
    "notes": "Entraînement en endurance fondamentale ou fractionné"
  },
  {
    "id": "rec-lwvqnude2",
    "name": "Cyclisme",
    "shortName": "Vélo",
    "type": "cardio",
    "category": "cardio",
    "primaryMuscle": "coeur",
    "secondaryMuscles": ["jambes"],
    "equipment": ["Vélo"],
    "notes": "Pédalage fluide et régulier"
  }
];

export const DEFAULT_WORKOUTS: Record<string, DayWorkout> = {
  "1": {
    "type": "hybrid",
    "strength": {
      "title": "Majeur pectoraux + rappel jambes & abdos & mollets",
      "sequence": "alternated",
      "sets": 4,
      "warmup": {
        "exerciseId": "rec-a8w91ilxm",
        "restDuration": 10,
        "workDuration": 120
      },
      "exercises": [
        {
          "exerciseId": "rec-5zudx2y3p",
          "restDuration": 30,
          "workDuration": 30
        },
        {
          "exerciseId": "rec-ngbr3onfp",
          "type": "dynamic",
          "restDuration": 20,
          "workDuration": 40
        },
        {
          "exerciseId": "rec-8iyra0jx2",
          "type": "dynamic",
          "restDuration": 30,
          "workDuration": 30
        },
        {
          "exerciseId": "rec-s3pz6qqup",
          "type": "dynamic",
          "restDuration": 20,
          "workDuration": 40
        }
      ],
      "finisher": [
        {
          "exerciseId": "rec-vy6u9hxl6",
          "sets": 3,
          "restDuration": 20,
          "workDuration": 20
        }
      ]
    },
    "cardio": {
      "title": "Récupération active",
      "exerciseId": "rec-wb70aenig",
      "durationMinutes": 30,
      "notes": "Facultatif : Course ou vélo très lent en endurance fondamentale (EF). Allure facile (vous devez pouvoir parler sans aucune gêne respiratoire). L'objectif est la récupération active et l'accumulation d'un temps d'effort doux."
    }
  },
  "2": {
    "type": "strength",
    "strength": {
      "title": "Majeur obliques + rappel dos & abdos & mollets",
      "sequence": "alternated",
      "sets": 4,
      "warmup": {
        "exerciseId": "rec-a8w91ilxm",
        "restDuration": 10,
        "workDuration": 120
      },
      "exercises": [
        {
          "exerciseId": "rec-3j8kop6wf",
          "restDuration": 20,
          "workDuration": 40
        },
        {
          "exerciseId": "rec-gsu0fsrix",
          "restDuration": 20,
          "workDuration": 40
        },
        {
          "exerciseId": "rec-45xzv61kc",
          "restDuration": 20,
          "workDuration": 40
        },
        {
          "exerciseId": "rec-8jn0o1ctc",
          "restDuration": 20,
          "workDuration": 40
        }
      ],
      "finisher": [
        {
          "exerciseId": "rec-93oenno2e",
          "sets": 2,
          "restDuration": 20,
          "workDuration": 40
        }
      ]
    }
  },
  "3": {
    "type": "hybrid",
    "strength": {
      "title": "Lombaires, fessiers & gainage profond",
      "sequence": "alternated",
      "sets": 4,
      "warmup": {
        "exerciseId": "rec-a8w91ilxm",
        "restDuration": 10,
        "workDuration": 120
      },
      "exercises": [
        {
          "exerciseId": "rec-dok63hb5f",
          "restDuration": 20,
          "workDuration": 40
        },
        {
          "exerciseId": "rec-ngbr3onfp",
          "restDuration": 20,
          "workDuration": 40
        },
        {
          "exerciseId": "rec-zgma4lgi4",
          "restDuration": 20,
          "workDuration": 40
        },
        {
          "exerciseId": "rec-lrp9i5pd1",
          "restDuration": 20,
          "workDuration": 40
        }
      ],
      "finisher": [
        {
          "exerciseId": "rec-ps0e9wbci",
          "sets": 2,
          "restDuration": 20,
          "workDuration": 40
        },
        {
          "exerciseId": "rec-cjal09c8y",
          "sets": 2,
          "restDuration": 20,
          "workDuration": 20
        }
      ]
    },
    "cardio": {
      "title": "Footing/Vélo progressif",
      "exerciseId": "rec-wb70aenig",
      "durationMinutes": 35,
      "notes": "Facultatif : Course ou vélo en endurance fondamentale (EF). Démarrez très calmement (échauffement ultra-facile) et augmentez de façon minime le rythme sur la fin si la forme le permet."
    }
  },
  "4": {
    "type": "strength",
    "strength": {
      "title": "Majeur jambes + rappel pectoraux & abdos & mollets",
      "sequence": "alternated",
      "sets": 4,
      "warmup": {
        "exerciseId": "rec-a8w91ilxm",
        "restDuration": 10,
        "workDuration": 120
      },
      "exercises": [
        {
          "exerciseId": "rec-47facvgch",
          "restDuration": 20,
          "workDuration": 40
        },
        {
          "exerciseId": "rec-972172uij",
          "restDuration": 30,
          "workDuration": 30
        },
        {
          "exerciseId": "rec-1nkdej4g3",
          "restDuration": 20,
          "workDuration": 40
        },
        {
          "exerciseId": "rec-8jn0o1ctc",
          "restDuration": 20,
          "workDuration": 40
        }
      ],
      "finisher": [
        {
          "exerciseId": "rec-pmfy666h2",
          "sets": 2,
          "restDuration": 20,
          "workDuration": 40
        }
      ]
    }
  },
  "5": {
    "type": "hybrid",
    "strength": {
      "title": "Majeur dos & trapèzes + rappel obliques & abdos & mollets",
      "sequence": "alternated",
      "sets": 4,
      "warmup": {
        "exerciseId": "rec-a8w91ilxm",
        "restDuration": 10,
        "workDuration": 120
      },
      "exercises": [
        {
          "exerciseId": "rec-5d0xmj6s0",
          "restDuration": 30,
          "workDuration": 30
        },
        {
          "exerciseId": "rec-3j8kop6wf",
          "restDuration": 20,
          "workDuration": 40
        },
        {
          "exerciseId": "rec-gsu0fsrix",
          "restDuration": 20,
          "workDuration": 40
        },
        {
          "exerciseId": "rec-s3pz6qqup",
          "restDuration": 20,
          "workDuration": 40
        }
      ],
      "finisher": [
        {
          "exerciseId": "rec-jvnf3wy84",
          "sets": 2,
          "restDuration": 30,
          "workDuration": 30
        }
      ]
    },
    "cardio": {
      "title": "Endurance fondamentale",
      "exerciseId": "rec-lwvqnude2",
      "durationMinutes": 30,
      "notes": "Facultatif : Sortie lente en endurance fondamentale (EF). L'objectif est d'évacuer le stress de la semaine et de préparer doucement le système cardio-respiratoire pour la séance longue du lendemain."
    }
  },
  "6": {
    "type": "cardio",
    "cardio": {
      "title": "Fractionné & Sortie Longue",
      "exerciseId": "rec-wb70aenig",
      "durationMinutes": 48,
      "distanceKm": 9.0,
      "detail": "30' à 5:40 + 4x500m à 4:00 + 10' à 6:00",
      "warmup": {
        "exerciseId": "rec-wb70aenig",
        "workDuration": 1800,
        "restDuration": 60,
        "allure": "5:40"
      },
      "sets": 4,
      "exercises": [
        {
          "exerciseId": "rec-wb70aenig",
          "distanceM": 500,
          "workDuration": 120,
          "restDuration": 60,
          "allure": "4:00"
        }
      ],
      "finisher": [
        {
          "exerciseId": "rec-wb70aenig",
          "sets": 1,
          "workDuration": 600,
          "restDuration": 0,
          "allure": "6:00"
        }
      ],
      "notes": "Échauffement 30 min en aisance respiratoire, puis 4 accélérations de 500m à allure 4:00/km (récupération 1 min trottée), suivi de 10 min de retour au calme."
    }
  },
  "0": {
    "type": "rest"
  }
};

export const DEFAULT_TEMPLATES: WorkoutTemplateData[] = [
  {
    id: 'rec-v5vvb682f',
    nom: 'Pectoraux & Triceps (Majeur pecs + rappel)',
    type: 'Hybride',
    description: 'Renforcement ciblé haut du corps avec rappel jambes et récupération active',
    workout: DEFAULT_WORKOUTS['1']
  },
  {
    id: 'rec-mu2q8kyf4',
    nom: 'Obliques & Dos (Majeur obliques + rappel)',
    type: 'Renfo',
    description: 'Focus ceinture abdominale, obliques et chaîne postérieure',
    workout: DEFAULT_WORKOUTS['2']
  },
  {
    id: 'rec-0dvbd795x',
    nom: 'Lombaires & Fessiers (Gainage profond)',
    type: 'Hybride',
    description: 'Travail postural, fessiers, bird dog et endurance fondamentale',
    workout: DEFAULT_WORKOUTS['3']
  },
  {
    id: 'rec-h24p7hkk1',
    nom: 'Jambes & Abdos (Majeur jambes + rappel)',
    type: 'Renfo',
    description: 'Squats, fentes, renforcement bas du corps et sangle abdominale',
    workout: DEFAULT_WORKOUTS['4']
  },
  {
    id: 'rec-x0ssfcx6g',
    nom: 'Dos & Trapèzes (Majeur dos + rappel)',
    type: 'Hybride',
    description: 'Tirages, shrugs, renforcement du dos et course à pied 30 min',
    workout: DEFAULT_WORKOUTS['5']
  },
  {
    id: 'rec-nylqq2ju2',
    nom: 'Cardio Fractionné & Sortie Longue',
    type: 'Cardio',
    description: "Échauffement 30' à 5:40 + 4x500m à 4:00 + 10' à 6:00 de retour au calme",
    workout: DEFAULT_WORKOUTS['6']
  },
  {
    id: 'rec-2suvhlzxs',
    nom: 'Repos & Récupération',
    type: 'Repos',
    description: 'Journée de récupération complète ou étirements passifs',
    workout: { type: 'rest' }
  }
];
