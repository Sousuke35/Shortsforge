const STORY_BANK = {
  mystery: [
    {
      title: 'The Door That Wasn\'t There Yesterday',
      scenes: [
        ['A normal morning', 'The hallway was empty when Alex left for school. But when he came back, a blue door was standing between two lockers.', 'THAT DOOR WASN\'T THERE'],
        ['A strange message', 'A note was taped to the handle. It said, "Do not open this after sunset." Alex laughed and put it in his pocket.', 'DO NOT OPEN IT'],
        ['The other side', 'At midnight, a soft knocking came from behind the door. Alex opened it just a little. On the other side was his own bedroom.', 'IT WAS HIS ROOM'],
        ['The impossible detail', 'Everything looked exactly the same, except another Alex was standing by the window, staring straight at him.', 'THERE WAS ANOTHER ALEX'],
        ['The warning', 'The other Alex pressed a hand against the glass and mouthed three words: "You came back." Then every light went out.', 'YOU CAME BACK'],
        ['The twist', 'In the morning, the hallway was empty again. But Alex found a new note in his pocket. This time, it was written in his own handwriting.', 'WHO LEFT THE NOTE?']
      ]
    },
    {
      title: 'The Player With No Username',
      scenes: [
        ['A late-night server', 'Mia joined a quiet server at 2 AM. There were no players online, but the player counter said one person was nearby.', 'SOMEONE WAS IN THE SERVER'],
        ['A silent follower', 'A character appeared at the end of the street. No username. No chat bubble. It turned and walked away.', 'NO USERNAME'],
        ['The same avatar', 'Mia followed it into an empty house. Every room had the same avatar standing in the corner.', 'THEY ALL LOOKED THE SAME'],
        ['A hidden room', 'Behind the stairs, she found a room filled with screenshots of her own character. The newest one showed her standing in that exact room.', 'A SCREENSHOT OF RIGHT NOW'],
        ['The message', 'The game chat opened by itself. One message appeared: "You finally found me."', 'YOU FINALLY FOUND ME'],
        ['The reveal', 'Mia left the server. Then her real phone lit up with a friend request from an account using a photo she had never uploaded.', 'THE REQUEST CAME AFTER SHE LEFT']
      ]
    }
  ],
  horror: [
    {
      title: 'Never Look Behind the Spawn Point',
      scenes: [
        ['The rule', 'Every player in the game knew one rule: never turn around at the spawn point after the clock hits midnight.', 'ONE RULE: NEVER TURN AROUND'],
        ['The countdown', 'Noah stayed online to prove the rumor was fake. The server clock reached 11:59, and the music suddenly stopped.', 'THE MUSIC STOPPED'],
        ['Footsteps', 'A slow set of footsteps started behind him. Noah checked the player list. He was the only one online.', 'HE WAS ALONE'],
        ['The shadow', 'A long shadow stretched across the floor and stopped right behind his character. Noah moved forward. The shadow did not.', 'IT DIDN\'T MOVE'],
        ['The turn', 'He finally turned around. A character with his exact face was standing there, holding a sign that read: "Wrong account."', 'WRONG ACCOUNT'],
        ['The last screen', 'The game closed. When Noah reopened it, his avatar was already standing at the spawn point. The clock said 11:59 again.', 'IT STARTED OVER']
      ]
    }
  ],
  friendship: [
    {
      title: 'The Friend Who Waited Every Day',
      scenes: [
        ['The quiet player', 'Every afternoon, Lily saw the same player sitting alone on the bench near the fountain. Nobody ever joined him.', 'ALWAYS ALONE'],
        ['The first hello', 'One day, she sat beside him and typed, "Want to play?" He replied, "I am waiting for someone."', 'HE WAS WAITING'],
        ['The promise', 'They played together all afternoon. Before leaving, he said his best friend had promised to come back one day.', 'A PROMISE FROM YEARS AGO'],
        ['The empty bench', 'Lily returned the next day, but the bench was empty. A small paper heart was lying where he used to sit.', 'THE BENCH WAS EMPTY'],
        ['The truth', 'An older player told her the account had belonged to his brother, who had stopped playing years ago.', 'HE HAD BEEN WAITING FOR YEARS'],
        ['The ending', 'Lily left a heart beside the fountain every day. She could not bring his friend back, but she made sure the bench was never lonely again.', 'SOME PROMISES DESERVE TO BE REMEMBERED']
      ]
    }
  ],
  betrayal: [
    {
      title: 'My Best Friend Stole My Secret Base',
      scenes: [
        ['The secret', 'Ethan spent three weeks building a hidden base under the map. Only one person knew where it was: his best friend, Jay.', 'ONLY ONE FRIEND KNEW'],
        ['The invitation', 'Jay asked to see the base. Ethan hesitated, then opened the secret entrance and showed him every room.', 'HE TRUSTED THE WRONG PERSON'],
        ['The warning', 'The next morning, a message appeared: "Your base has been discovered." Ethan rushed online.', 'BASE COMPROMISED'],
        ['The betrayal', 'Every chest was empty. The doors had new locks. A sign on the wall said, "Thanks for the tour."', 'THANKS FOR THE TOUR'],
        ['The plan', 'Ethan did not argue. He quietly built a second base, this time with a fake entrance and a trap.', 'HE HAD A PLAN'],
        ['The twist', 'Jay came back to steal again, opened the fake door, and fell into a room full of his own stolen items. Ethan had kept the receipts.', 'THE RECEIPTS NEVER LIE']
      ]
    }
  ]
};

const CHARACTER_NAMES = ['Alex', 'Mia', 'Noah', 'Lily', 'Ethan', 'Jay', 'Kai', 'Zoe'];

function seededShuffle(items, seed) {
  const copy = [...items];
  let state = seed >>> 0;
  for (let i = copy.length - 1; i > 0; i--) {
    state = (state * 1664525 + 1013904223) >>> 0;
    const j = state % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function createStory({ genre = 'mystery', length = 45, title = '' } = {}) {
  const bank = STORY_BANK[genre] || STORY_BANK.mystery;
  const story = bank[Math.floor(Math.random() * bank.length)];
  const targetCount = length <= 30 ? 4 : length <= 45 ? 5 : 6;
  const sourceScenes = Array.from({ length: targetCount }, (_, index) => {
    const sourceIndex = Math.round(index * (story.scenes.length - 1) / (targetCount - 1));
    return story.scenes[sourceIndex];
  });
  const duration = Number(length) / sourceScenes.length;
  const colorSets = {
    mystery: ['#9b8af5', '#69d3d0'], horror: ['#d45b72', '#9f7de9'],
    friendship: ['#f1b66f', '#71d7c6'], betrayal: ['#f08464', '#8c9cf5']
  };
  const colors = colorSets[genre] || colorSets.mystery;
  const lead = CHARACTER_NAMES[Math.floor(Math.random() * CHARACTER_NAMES.length)];
  const second = CHARACTER_NAMES.filter(name => name !== lead)[Math.floor(Math.random() * (CHARACTER_NAMES.length - 1))];
  return {
    title: title.trim() || story.title,
    genre,
    length: Number(length),
    scenes: sourceScenes.map((scene, index) => ({
      id: `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 7)}`,
      title: scene[0],
      narration: scene[1].replaceAll('Alex', lead).replaceAll('Mia', lead).replaceAll('Noah', lead).replaceAll('Lily', lead).replaceAll('Ethan', lead).replaceAll('Jay', second),
      caption: scene[2],
      setting: ['school hallway', 'quiet street', 'mysterious room', 'neon city', 'dark corridor', 'spawn plaza'][index % 6],
      duration,
      lead,
      partner: second,
      accent: colors[index % colors.length],
      mood: genre
    }))
  };
}

export function createBlankScene(index = 0) {
  return {
    id: `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 7)}`,
    title: `New scene ${index + 1}`,
    narration: 'Write what happens in this scene. Keep the line clear, visual, and easy to narrate.',
    caption: 'WHAT HAPPENS NEXT?',
    setting: 'neon city', duration: 6, lead: 'Alex', partner: 'Mia', accent: '#9b8af5', mood: 'mystery'
  };
}
