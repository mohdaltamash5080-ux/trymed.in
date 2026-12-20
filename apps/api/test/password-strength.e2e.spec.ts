import { weakPasswordReason } from '../src/auth/dto';

describe('password strength', () => {
  it.each(['12345678', 'password', 'aaaaaaaa', 'Password123', 'qwerty123', 'abcdefgh', '99999999'])('rejects %s', (pw) => expect(weakPasswordReason(pw)).not.toBeNull());
  it.each(['longpassword1', 'DemoPass#2026', 'Tr7!mapleRiver'])('accepts %s', (pw) => expect(weakPasswordReason(pw)).toBeNull());
});
