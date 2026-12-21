// The lobby title: a greeting for the hour of the day (5-11 morning, 12-16 afternoon, 17-21 evening, otherwise night).
export type GreetingKind = 'greetMorning' | 'greetAfternoon' | 'greetEvening' | 'greetNight';

export function greetingKind(hour: number): GreetingKind {
  if (hour >= 5 && hour < 12) return 'greetMorning';
  if (hour >= 12 && hour < 17) return 'greetAfternoon';
  if (hour >= 17 && hour < 22) return 'greetEvening';
  return 'greetNight';
}
