export const mangadexSearchResponse = {
  result: 'ok',
  response: 'collection',
  data: [
    {
      id: 'manga-ko-1',
      type: 'manga',
      attributes: {
        title: { en: 'Solo Leveling' },
        altTitles: [{ ko: '나 혼자만 레벨업' }],
        description: { en: 'Ten years ago, the Gate appeared.' },
        originalLanguage: 'ko',
        status: 'completed',
        year: 2018,
        contentRating: 'safe',
        tags: [
          {
            id: 'tag-action',
            type: 'tag',
            attributes: { name: { en: 'Action' } },
          },
          {
            id: 'tag-fantasy',
            type: 'tag',
            attributes: { name: { en: 'Fantasy' } },
          },
        ],
      },
      relationships: [
        {
          id: 'cover-1',
          type: 'cover_art',
          attributes: { fileName: 'solo-cover.jpg' },
        },
      ],
    },
    {
      id: 'manga-zh-2',
      type: 'manga',
      attributes: {
        title: { en: 'Tales of Demons and Gods' },
        altTitles: [],
        description: { en: 'A cultivator returns to the past.' },
        originalLanguage: 'zh',
        status: 'ongoing',
        year: 2015,
        contentRating: 'safe',
        tags: [],
      },
      relationships: [],
    },
    {
      id: 'manga-ja-3',
      type: 'manga',
      attributes: {
        title: { 'ja-ro': 'Berserk' },
        altTitles: [],
        description: {},
        originalLanguage: 'ja',
        status: 'ongoing',
        year: 1989,
        contentRating: 'suggestive',
        tags: [
          {
            id: 'tag-dark',
            type: 'tag',
            attributes: { name: { en: 'Dark Fantasy' } },
          },
        ],
      },
      relationships: [
        {
          id: 'cover-3',
          type: 'cover_art',
          attributes: { fileName: 'berserk.png' },
        },
      ],
    },
  ],
  limit: 20,
  offset: 0,
  total: 3,
};

export const mangadexSeriesDetailResponse = {
  result: 'ok',
  response: 'entity',
  data: {
    id: 'manga-ko-1',
    type: 'manga',
    attributes: {
      title: { en: 'Solo Leveling' },
      altTitles: [{ ko: '나 혼자만 레벨업' }, { 'ja-ro': 'Ore Dake Level Up na Ken' }],
      description: {
        en: 'Ten years ago, the Gate appeared and connected the real world with the realm of magic and monsters.',
      },
      originalLanguage: 'ko',
      status: 'completed',
      year: 2018,
      contentRating: 'safe',
      tags: [
        {
          id: 'tag-action',
          type: 'tag',
          attributes: { name: { en: 'Action' } },
        },
      ],
    },
    relationships: [
      {
        id: 'cover-1',
        type: 'cover_art',
        attributes: { fileName: 'solo-cover.jpg' },
      },
      {
        id: 'author-1',
        type: 'author',
        attributes: { name: 'Chugong' },
      },
      {
        id: 'artist-1',
        type: 'artist',
        attributes: { name: 'DUBU (REDICE STUDIO)' },
      },
    ],
  },
};

export const mangadexChaptersResponse = {
  result: 'ok',
  response: 'collection',
  data: [
    {
      id: 'chap-1',
      type: 'chapter',
      attributes: {
        volume: '1',
        chapter: '1',
        title: 'Prologue',
        translatedLanguage: 'en',
        publishAt: '2021-01-01T00:00:00+00:00',
        pages: 24,
        externalUrl: null,
      },
      relationships: [
        {
          id: 'group-1',
          type: 'scanlation_group',
          attributes: { name: 'Flame Scans' },
        },
      ],
    },
    {
      id: 'chap-oneshot',
      type: 'chapter',
      attributes: {
        volume: null,
        chapter: null,
        title: 'Oneshot Special',
        translatedLanguage: 'en',
        publishAt: '2021-02-01T00:00:00+00:00',
        pages: 18,
        externalUrl: null,
      },
      relationships: [
        {
          id: 'group-2',
          type: 'scanlation_group',
          attributes: { name: 'Solo Scans' },
        },
      ],
    },
    {
      id: 'chap-external',
      type: 'chapter',
      attributes: {
        volume: '2',
        chapter: '2',
        title: null,
        translatedLanguage: 'en',
        publishAt: '2021-03-01T00:00:00+00:00',
        pages: 0,
        externalUrl: 'https://example.com/official/2',
      },
      relationships: [],
    },
  ],
  limit: 100,
  offset: 0,
  total: 3,
};

export const mangadexAtHomeResponse = {
  result: 'ok',
  baseUrl: 'https://cmdxd98sb0x3yprd.mangadex.network',
  chapter: {
    hash: 'abcdef1234567890',
    data: ['x1-abc.png', 'x2-def.jpg'],
    dataSaver: ['x1-abc.jpg', 'x2-def.jpg'],
  },
};
