import { useEffect, useState } from 'react';
import { getCachedActiveCharacter, type ActiveCharacterState } from '../avatars';

interface MadeleineAvatarProps {
  mouthOpen: number; // 0..1 real-time audio amplitude
  mouthSpread?: number; // 0..1 high-frequency brightness for mouth width
  speaking: boolean;
  listening: boolean;
  thinking: boolean;
}

export function MadeleineAvatar({
  mouthOpen,
  mouthSpread = 0.35,
  speaking,
  listening,
  thinking,
}: MadeleineAvatarProps) {
  const [character, setCharacter] = useState<ActiveCharacterState>(getCachedActiveCharacter);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    const onCharChange = (e: Event) => {
      const next = (e as CustomEvent<ActiveCharacterState>).detail;
      if (next?.id) {
        setCharacter(next);
        setImgError(false);
      }
    };
    window.addEventListener('madeleine-character-change', onCharChange);
    return () => window.removeEventListener('madeleine-character-change', onCharChange);
  }, []);

  const clampedMouth = Math.max(0, Math.min(1, mouthOpen));
  const clampedSpread = Math.max(0, Math.min(1, mouthSpread));
  const isMouthOpen = speaking && clampedMouth >= 0.05;
  const mouthHeightPct = 1.1 + clampedMouth * 3.6;
  const mouthWidthPct = 5.2 + clampedSpread * 2.4;

  const statusText = speaking
    ? `${character.name} · Speaking`
    : listening
      ? 'Listening...'
      : thinking
        ? 'Thinking...'
        : `${character.name} · Ready`;

  return (
    <div className="avatar-card">
      <div className="avatar-stage">
        <div
          className={`avatar-glow ${speaking ? 'active' : ''} ${listening ? 'listening' : ''}`}
          style={
            speaking
              ? { transform: `scale(${1 + clampedMouth * 0.1})`, opacity: 0.3 + clampedMouth * 0.45 }
              : undefined
          }
        />

        {!imgError ? (
          <div
            className={`avatar-portrait-wrap ${speaking ? 'speaking' : 'idle'}`}
            style={
              speaking
                ? {
                    transform: `translateY(${(-clampedMouth * 2.5).toFixed(2)}px) scale(${(
                      1 +
                      clampedMouth * 0.012
                    ).toFixed(4)})`,
                  }
                : undefined
            }
          >
            <img
              src={character.src}
              alt={character.name}
              className="avatar-portrait-img"
              onError={() => setImgError(true)}
            />
            {isMouthOpen && (
              <>
                <div
                  className="avatar-mouth-blend"
                  style={{
                    top: character.mouthTop,
                    width: `${(mouthWidthPct + 2.2).toFixed(2)}%`,
                    height: `${(mouthHeightPct + 1.4).toFixed(2)}%`,
                  }}
                />
                <svg
                  className="avatar-mouth-svg"
                  viewBox="0 0 40 28"
                  preserveAspectRatio="none"
                  style={{
                    top: character.mouthTop,
                    width: `${mouthWidthPct.toFixed(2)}%`,
                    height: `${mouthHeightPct.toFixed(2)}%`,
                  }}
                  aria-hidden="true"
                >
                  <defs>
                    <clipPath id="anime-mouth-clip">
                      <path d="M 3 8 Q 20 4 37 8 Q 36 25 20 26 Q 4 25 3 8 Z" />
                    </clipPath>
                  </defs>
                  <g clipPath="url(#anime-mouth-clip)">
                    <rect x="0" y="0" width="40" height="28" fill="#5b1526" />
                    <path d="M 5 5 Q 20 3 35 5 L 35 11 Q 20 9 5 11 Z" fill="#fff7f5" opacity="0.92" />
                    <ellipse cx="20" cy="24" rx="13" ry="8" fill="#e15b75" opacity="0.88" />
                  </g>
                  <path
                    d="M 3 8 Q 20 4 37 8 Q 36 25 20 26 Q 4 25 3 8 Z"
                    fill="none"
                    stroke="#3b161e"
                    strokeWidth="2.1"
                    strokeLinejoin="round"
                  />
                </svg>
              </>
            )}
          </div>
        ) : (
          <div className="empty-state" style={{ padding: '1rem' }}>
            Avatar image not found at <code>{character.src}</code>.
          </div>
        )}
      </div>

      <div className="avatar-footer">
        <span className={`avatar-status ${speaking ? 'speaking' : listening ? 'listening' : ''}`}>
          {speaking && (
            <span className="speaking-bars" aria-hidden="true">
              <i style={{ height: `${Math.round(35 + clampedMouth * 65)}%` }} />
              <i style={{ height: `${Math.round(55 + clampedMouth * 45)}%` }} />
              <i style={{ height: `${Math.round(30 + clampedMouth * 70)}%` }} />
              <i style={{ height: `${Math.round(45 + clampedMouth * 55)}%` }} />
            </span>
          )}
          <span>{statusText}</span>
        </span>
      </div>
    </div>
  );
}
