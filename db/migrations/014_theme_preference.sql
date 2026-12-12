-- Colour theme the person chose: follow the device (system), or always light or dark. Applies on every device they sign in on.
ALTER TABLE users ADD COLUMN IF NOT EXISTS theme_preference text NOT NULL DEFAULT 'system' CHECK (theme_preference IN ('system', 'light', 'dark'));
