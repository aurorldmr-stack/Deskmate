#include <Adafruit_NeoPixel.h>

// DeskMate assembled prototype. Timing/RGB values are calibration defaults.
const byte DATA_PIN = 9;
const uint16_t PIXEL_COUNT = 17;
const uint8_t BRIGHTNESS = 32;
const unsigned long TIMEOUT_MS = 120000UL;
const unsigned long BREATH_MS = 4000UL;
const unsigned long CHASE_MS = 3400UL;
Adafruit_NeoPixel strip(PIXEL_COUNT, DATA_PIN, NEO_GRB + NEO_KHZ800);
char state = 'O';
unsigned long lastCommandAt = 0;
unsigned long stateStartedAt = 0;
unsigned long lastFrameAt = 0;

void showColor(uint8_t r, uint8_t g, uint8_t b) {
  for (uint16_t i = 0; i < PIXEL_COUNT; ++i) {
    strip.setPixelColor(i, strip.Color(r, g, b));
  }
  strip.show();
}

void renderState(unsigned long now) {
  if ((unsigned long)(now - lastFrameAt) < 20UL) return;
  lastFrameAt = now;
  if (state == 'I') {
    unsigned long phase = (unsigned long)(now - stateStartedAt) % BREATH_MS;
    float t = (phase < BREATH_MS / 2 ? phase : BREATH_MS - phase) / (BREATH_MS / 2.0f);
    float level = 0.04f + 0.96f * t * t * (3.0f - 2.0f * t);
    showColor((uint8_t)(255 * level), (uint8_t)(210 * level),
              (uint8_t)(65 * level));
  } else if (state == 'W') {
    // A soft warm-white highlight travels around the 17-pixel ring.
    float head = ((unsigned long)(now - stateStartedAt) % CHASE_MS)
                 * (float)PIXEL_COUNT / CHASE_MS;
    for (uint16_t i = 0; i < PIXEL_COUNT; ++i) {
      float distance = (float)i - head;
      if (distance < 0) distance = -distance;
      if (distance > PIXEL_COUNT / 2.0f) distance = PIXEL_COUNT - distance;
      float level = distance < 2.5f ? 1.0f - distance / 2.5f : 0;
      strip.setPixelColor(i, strip.Color((uint8_t)(255 * level),
                          (uint8_t)(210 * level), (uint8_t)(170 * level)));
    }
    strip.show();
  } else if (state == 'G') {
    unsigned long elapsed = (unsigned long)(now - stateStartedAt);
    uint8_t green = elapsed >= 1000UL ? 255 : (uint8_t)(255UL * elapsed / 1000UL);
    showColor(0, green, 0);
  } else if (state == 'R') {
    showColor(255, 0, 0);
  } else if (state == 'Y') {
    // Clarification is steady yellow; pale breathing yellow is neutral idle.
    showColor(255, 150, 0);
  } else {
    showColor(0, 0, 0);
  }
}

void setState(char next, unsigned long now) {
  // Repeated valid commands renew the lease without restarting animation.
  if (next != state) stateStartedAt = now;
  state = next;
  lastCommandAt = now;
  lastFrameAt = now - 20UL;
  renderState(now);
}

void reportStatus() {
  Serial.print(F("STATUS DESKMATE_STRIP_17_V3 PIXELS=17 PIN=9 BRIGHTNESS=32 STATE="));
  Serial.print(state);
  Serial.println(F(" TTL_MS=120000 IDLE_TTL_MS=0"));
}

void setup() {
  strip.begin();
  strip.setBrightness(BRIGHTNESS);
  showColor(0, 0, 0); // Boot without a live host: off, not a stale verdict.
  Serial.begin(9600);
  Serial.println(F("READY COLORS"));
}

void loop() {
  unsigned long now = millis();
  if (Serial.available() > 0) {
    char command = Serial.read();
    switch (command) {
      case 'R': setState(command, now); Serial.println(F("OK RED")); break;
      case 'Y': setState(command, now); Serial.println(F("OK YELLOW")); break;
      case 'G': setState(command, now); Serial.println(F("OK GREEN")); break;
      case 'I': setState(command, now); Serial.println(F("OK IDLE")); break;
      case 'W': setState(command, now); Serial.println(F("OK WORKING")); break;
      case 'O': setState(command, now); Serial.println(F("OK OFF")); break;
      case '?': reportStatus(); break; // Does not renew the state lease.
      case '\r': case '\n': case ' ': case '\t': break;
      default:
        setState('O', now);
        Serial.println(F("ERROR: send R Y G W I O or ?; OFF"));
        break;
    }
  }
  // Neutral idle persists; verdicts and working state expire without renewal.
  if (state != 'O' && state != 'I' && (unsigned long)(now - lastCommandAt) >= TIMEOUT_MS) {
    setState('O', now);
    Serial.println(F("EVENT TIMEOUT OFF"));
  }
  renderState(now);
}
