import { describe, expect, it } from 'vitest';

import { bioWords, communityNames } from '../../src/data/naming';

describe('community names from biographies', () => {
  it('drops links, handles and stop words', () => {
    expect(bioWords('Journalist for @bbcnews and the www.example.com/x daily')).toEqual(['journalist', 'daily']);
  });

  it('names a community after the words most of its members share and few others use', () => {
    const members = [
      { community: 0, bio: 'Journalist covering Gaza' },
      { community: 0, bio: 'Journalist and activist' },
      { community: 0, bio: 'Freelance journalist' },
      { community: 1, bio: 'Gaza doctor and volunteer' },
      { community: 1, bio: 'Doctor · Gaza · volunteer' },
      { community: 2, bio: 'Cooking recipes' },
    ];
    const [journalists, doctors, single] = communityNames(members, 3);
    expect(journalists).toBe('Journalist');
    expect(doctors).not.toBeNull();
    expect(doctors).toMatch(/Doctor|Volunteer/);
    expect(single).toBeNull();                  // one biography is too little
  });

  it('gives no name to communities without biographies and ignores unclustered members', () => {
    expect(communityNames([{ community: 0, bio: 'hello world' }], 2)).toEqual([null, null]);
    expect(communityNames([{ community: 65535, bio: 'nurse nurse' }, { community: 65535, bio: 'nurse' }], 1)).toEqual([null]);
  });
});
