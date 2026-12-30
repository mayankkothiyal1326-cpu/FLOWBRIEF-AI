import type {
  Brief,
  ChangeSummaryEntry,
  ChecklistItem,
  ClarificationQuestion,
  ComplexityLevel,
  CreateBriefInput,
  DecisionItem,
  RequirementItem,
  UnclearItem,
} from '../types';
import { computeBriefStatus } from '../utils/briefLogic';
import { generateId } from '../utils/formatters';
import type { IAIService } from './interfaces';

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

interface DynamicQuestionCandidate {
  category: string;
  question: string;
  hint: string;
  derivedRequirementPrefix: string;
  /** If true, this information was already supplied by the user — skip to avoid repetition. */
  alreadyProvided?: (lowerText: string) => boolean;
}

interface ProjectAnalysisProfile {
  label: string;
  deliverables: string[];
  risks: string[];
  functional: string[];
  nonFunctional: string[];
  decisions: string[];
  candidateQuestions: DynamicQuestionCandidate[];
}

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'if', 'so', 'to', 'of', 'in', 'on', 'for',
  'with', 'at', 'by', 'from', 'as', 'is', 'are', 'was', 'were', 'be', 'been',
  'we', 'i', 'our', 'my', 'your', 'their', 'they', 'them', 'it', 'its', 'this',
  'that', 'these', 'those', 'want', 'need', 'needs', 'build', 'create', 'make',
  'help', 'allow', 'can', 'will', 'would', 'should', 'could', 'about', 'like',
  'into', 'one', 'place', 'very', 'good', 'best', 'new', 'app', 'website', 'web',
  'site', 'platform', 'system', 'tool', 'project', 'simple', 'modern', 'clean',
  'nice', 'using', 'used', 'users', 'user', 'people', 'customers', 'customer',
  'clients', 'client', 'online', 'easily', 'manage', 'management', 'also', 'more',
]);

function extractTopicTerms(title: string, description: string): string[] {
  const combined = `${title} ${title} ${description}`.toLowerCase();
  const tokens = combined.match(/[a-z][a-z0-9-]{2,}/g) ?? [];
  const counts = new Map<string, number>();

  for (const token of tokens) {
    if (STOP_WORDS.has(token)) continue;
    counts.set(token, (counts.get(token) ?? 0) + 1);
  }

  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([word]) => word)
    .slice(0, 6);
}

function cleanSubjectPhrase(title: string): string {
  const cleaned = title.trim().replace(/[.!?]+$/, '');
  if (!cleaned) return 'this project';
  return cleaned;
}

function targetQuestionCount(title: string, description: string): number {
  const text = `${title} ${description}`.toLowerCase();
  const wordCount = text.split(/\s+/).filter(Boolean).length;
  const featureSignals = [
    /\b(pay|payment|payments|price|pricing|checkout|subscription|billing|invoice)\b/,
    /\b(login|sign up|signup|account|accounts|profile|role|roles|admin|staff|team)\b/,
    /\b(book|booking|appointment|schedule|calendar|reservation)\b/,
    /\b(order|orders|delivery|pickup|shipping|track|tracking|cart)\b/,
    /\b(upload|file|files|photo|photos|video|gallery|chat|message|notification)\b/,
    /\b(map|location|search|filter|review|rating|report|dashboard|export)\b/,
    /\b(multi|multiple|vendor|vendors|kitchen|kitchens|branch|branches|marketplace)\b/,
  ].filter((re) => re.test(text)).length;

  if (featureSignals >= 4 || wordCount >= 55) return 6;
  if (featureSignals >= 2 || wordCount >= 28) return 5;
  if (wordCount >= 14) return 4;
  return 3;
}

function analyseProjectContext(title: string, description: string): ProjectAnalysisProfile {
  const combined = `${title} ${description}`.toLowerCase();
  const subject = cleanSubjectPhrase(title);
  const terms = extractTopicTerms(title, description);
  const primaryTerm = terms[0] ?? 'service';
  const secondaryTerm = terms[1] ?? '';

  // 1. Cloud Kitchen / Food Ordering / Meal Delivery
  if (/\b(cloud kitchen|ghost kitchen|tiffin|meal prep|food delivery|food order|food ordering|takeaway|takeout|catering|bakery|kitchen|kitchens)\b/.test(combined)) {
    return {
      label: 'cloud kitchen or food ordering service',
      deliverables: [
        'Menu layout with food photos, categories, and prices',
        'Customer ordering flow and order summary screen',
        'Kitchen order list view for preparing and packing meals',
        'Delivery and pickup option rules',
        'Simple launch checklist before taking live orders',
      ],
      risks: [
        'Unclear delivery areas or wait times can frustrate hungry customers.',
        'Out-of-stock menu items need an easy way to pause quickly.',
      ],
      functional: [
        'Customers browse the menu and place food orders',
        'Staff see new orders clearly and mark them ready',
        'Customers know whether their food is being prepared or on the way',
      ],
      nonFunctional: [
        'Easy to read and order quickly on a phone',
        'Fast menu loading even on slower mobile connections',
        'Clear prices, delivery fees, and estimated times',
      ],
      decisions: [
        'Choose whether orders come directly through your site or also through food delivery apps.',
        'Decide how customers pay (online before ordering, cash on delivery, or both).',
      ],
      candidateQuestions: [
        {
          category: 'Ordering',
          question: 'Will customers order food directly on this website?',
          hint: 'e.g., yes directly here, or send them to WhatsApp / another food app',
          derivedRequirementPrefix: 'Direct ordering',
          alreadyProvided: (t) => /\b(order directly|direct order|place orders? online|checkout)\b/.test(t),
        },
        {
          category: 'Delivery & Pickup',
          question: 'Do you need home delivery, pickup, or both?',
          hint: 'e.g., home delivery within 5 km plus self-pickup',
          derivedRequirementPrefix: 'Delivery and pickup',
          alreadyProvided: (t) => /\b(home delivery|pickup|pick-up|takeaway|dine-in)\b/.test(t),
        },
        {
          category: 'Delivery Area',
          question: 'Which areas will you deliver to, and will you charge a delivery fee?',
          hint: 'e.g., city center only, free delivery over a set order amount',
          derivedRequirementPrefix: 'Delivery zone and fee',
          alreadyProvided: (t) => /\b(delivery fee|free delivery|radius|km|zip code|postcode)\b/.test(t),
        },
        {
          category: 'Kitchen Setup',
          question: 'Will multiple kitchens or brands use this platform?',
          hint: 'e.g., just one kitchen brand, or several partner kitchens',
          derivedRequirementPrefix: 'Number of kitchens',
          alreadyProvided: (t) => /\b(single kitchen|one kitchen|multiple kitchens|multi-kitchen|several kitchens)\b/.test(t),
        },
        {
          category: 'Payments',
          question: 'How should customers pay for their meals?',
          hint: 'e.g., online card/UPI payment, cash on delivery, or both',
          derivedRequirementPrefix: 'Payment options',
          alreadyProvided: (t) => /\b(cash on delivery|cod|stripe|upi|online payment|card payment)\b/.test(t),
        },
        {
          category: 'Order Updates',
          question: 'Should customers track live order status from cooking to delivery?',
          hint: 'e.g., simple Preparing / Ready / Delivered updates, or live driver map',
          derivedRequirementPrefix: 'Order status updates',
          alreadyProvided: (t) => /\b(track order|order tracking|live status|driver map)\b/.test(t),
        },
        {
          category: 'Menu Control',
          question: 'Do you need a simple way to update daily specials or mark dishes sold out?',
          hint: 'e.g., menu stays the same, or changes daily',
          derivedRequirementPrefix: 'Menu updates',
          alreadyProvided: (t) => /\b(sold out|daily special|menu editor|update menu)\b/.test(t),
        },
      ],
    };
  }

  // 2. Barber Shop / Hair Salon / Spa / Grooming
  if (/\b(barber|barbershop|hair salon|salon|haircut|haircuts|grooming|spa|nails|massage|stylist|beauty parlor|beauty parlour)\b/.test(combined)) {
    return {
      label: 'barber shop or salon booking site',
      deliverables: [
        'Services and price list organized clearly by category',
        'Online booking flow with date, time, and service choice',
        'Shop hours, location map, and contact details',
        'Reminder and cancellation rules for booked slots',
        'Photo gallery showcasing haircuts or studio work',
      ],
      risks: [
        'Double bookings can happen if walk-in appointments are not tracked in the same schedule.',
        'Last-minute cancellations need clear notice rules upfront.',
      ],
      functional: [
        'Visitors view available services, lengths, and prices',
        'Customers pick a date and open time slot to book',
        'Staff view and manage the daily appointment list',
      ],
      nonFunctional: [
        'Fast one-handed booking on phones',
        'Clear confirmation message with time and shop address',
        'Clean look that matches the shop atmosphere',
      ],
      decisions: [
        'Decide whether customers pay online to hold a slot or pay in the shop after their visit.',
        'Confirm if walk-in customers will be added manually to the same calendar.',
      ],
      candidateQuestions: [
        {
          category: 'Online Booking',
          question: 'Do customers need to book appointments online?',
          hint: 'e.g., yes choose date and time online, or just call / walk in',
          derivedRequirementPrefix: 'Online booking',
          alreadyProvided: (t) => /\b(online appointment|book online|online booking|booking system)\b/.test(t),
        },
        {
          category: 'Choosing Staff',
          question: 'Can customers pick their preferred barber or stylist when booking?',
          hint: 'e.g., choose a specific barber, or pick "first available"',
          derivedRequirementPrefix: 'Barber selection',
          alreadyProvided: (t) => /\b(choose (a |their )?(barber|stylist)|select barber|specific barber|first available)\b/.test(t),
        },
        {
          category: 'Services & Prices',
          question: 'Do you want to show every service with its price and length?',
          hint: 'e.g., Haircut (30 min) - $25, Beard Trim (15 min) - $15',
          derivedRequirementPrefix: 'Service list and pricing',
          alreadyProvided: (t) => /\b(price list|prices|pricing|service menu|show services)\b/.test(t),
        },
        {
          category: 'Payments',
          question: 'Will customers pay in the shop or pay a deposit when booking?',
          hint: 'e.g., pay at the shop after the haircut, or small deposit to prevent no-shows',
          derivedRequirementPrefix: 'Booking payments',
          alreadyProvided: (t) => /\b(deposit|prepay|pay at the shop|pay online|pay in person)\b/.test(t),
        },
        {
          category: 'Reminders',
          question: 'Should customers get automatic reminders by text or email before their visit?',
          hint: 'e.g., email confirmation only, or SMS reminder 2 hours before',
          derivedRequirementPrefix: 'Appointment reminders',
          alreadyProvided: (t) => /\b(sms reminder|text reminder|email reminder|automatic reminder)\b/.test(t),
        },
        {
          category: 'Locations',
          question: 'Is this for one shop location or multiple branches?',
          hint: 'e.g., one neighborhood shop, or three branches across town',
          derivedRequirementPrefix: 'Shop locations',
          alreadyProvided: (t) => /\b(one location|single shop|multiple branches|branches|two locations)\b/.test(t),
        },
      ],
    };
  }

  // 3. Restaurant / Cafe
  if (/\b(restaurant|cafe|coffee shop|bistro|diner|pizzeria|menu|table reservation|dining)\b/.test(combined)) {
    return {
      label: 'restaurant or cafe website',
      deliverables: [
        'Digital menu with categories, dietary labels, and prices',
        'Opening hours, address, and contact details section',
        'Primary guest action (table booking or online ordering)',
        'Food and space photo showcase',
        'Simple mobile layout for guests checking on the go',
      ],
      risks: [
        'Menu changes and seasonal dishes become hard to manage if not easy to update.',
        'Large food photos can slow down phone browsing if not optimized.',
      ],
      functional: [
        'Guests browse food and drink items with prices',
        'Guests find opening hours, address, and directions quickly',
        'Guests reserve a table or place an order if enabled',
      ],
      nonFunctional: [
        'Fast loading on mobile phones',
        'Readable menu text without zooming in',
        'Clear allergen or dietary tags where relevant',
      ],
      decisions: [
        'Confirm whether table reservations happen directly on the site or through an existing booking service.',
      ],
      candidateQuestions: [
        {
          category: 'Reservations',
          question: 'Do guests need to book a table online?',
          hint: 'e.g., yes pick party size and time, or walk-ins only',
          derivedRequirementPrefix: 'Table reservations',
          alreadyProvided: (t) => /\b(book a table|table booking|table reservation|reserve a table|walk-in)\b/.test(t),
        },
        {
          category: 'Online Orders',
          question: 'Should guests also order takeaway or delivery from this site?',
          hint: 'e.g., menu view only, or full ordering',
          derivedRequirementPrefix: 'Takeaway or delivery ordering',
          alreadyProvided: (t) => /\b(takeaway|takeout|online order|delivery|pickup)\b/.test(t),
        },
        {
          category: 'Menu Details',
          question: 'Do you want to highlight vegetarian, vegan, or allergy info on menu items?',
          hint: 'e.g., simple labels next to dishes',
          derivedRequirementPrefix: 'Dietary labels',
          alreadyProvided: (t) => /\b(vegan|vegetarian|gluten|allergen|dietary)\b/.test(t),
        },
        {
          category: 'Events & Catering',
          question: 'Do you also take private party or catering requests?',
          hint: 'e.g., add a quick inquiry form for groups',
          derivedRequirementPrefix: 'Events and catering',
          alreadyProvided: (t) => /\b(catering|private party|group booking|events?)\b/.test(t),
        },
        {
          category: 'Locations',
          question: 'Does the restaurant have one location or multiple branches?',
          hint: 'e.g., one main cafe, or two city spots',
          derivedRequirementPrefix: 'Branch count',
          alreadyProvided: (t) => /\b(single location|one location|multiple branches|branches)\b/.test(t),
        },
      ],
    };
  }

  // 4. E-commerce / Online Store
  if (/\b(shop|store|ecommerce|e-commerce|checkout|cart|products?|merch|boutique|retail|mugs?|clothing|jewelry|jewellery|shoes|furniture)\b/.test(combined)) {
    return {
      label: 'online store',
      deliverables: [
        'Product listing pages with photos, filters, and prices',
        'Product detail pages with options and stock status',
        'Shopping cart and straightforward checkout flow',
        'Order confirmation email and customer receipt summary',
        'Store guide for adding products and handling returns',
      ],
      risks: [
        'Unclear shipping fees, taxes, or return policies often slow down launch.',
        'Product photos and descriptions take time to gather if not ready upfront.',
      ],
      functional: [
        'Shoppers browse and search products easily',
        'Shoppers add items to a cart and complete checkout',
        'Store owner views new orders and updates availability',
      ],
      nonFunctional: [
        'Smooth shopping and checkout on phones',
        'Safe handling of customer payments and shipping addresses',
        'Clear shipping times and return terms before paying',
      ],
      decisions: [
        'Decide whether shoppers can check out as guests or must create an account first.',
        'Choose how shipping fees are calculated (flat rate, free over an amount, or live rates).',
      ],
      candidateQuestions: [
        {
          category: 'Products',
          question: 'What exact products will you sell, and roughly how many items at launch?',
          hint: 'e.g., around 30 handmade ceramic mugs in 4 colors',
          derivedRequirementPrefix: 'Products and catalogue size',
          alreadyProvided: (t) => /\b(\d+\s*(products?|items?|skus?|designs?)|catalog|catalogue)\b/.test(t),
        },
        {
          category: 'Payments',
          question: 'Do you need online payments at checkout, and which methods?',
          hint: 'e.g., credit/debit cards, Apple Pay, PayPal, or cash on delivery',
          derivedRequirementPrefix: 'Payment methods',
          alreadyProvided: (t) => /\b(stripe|paypal|apple pay|upi|cash on delivery|online payment|cards?)\b/.test(t),
        },
        {
          category: 'Order Tracking',
          question: 'Should customers be able to track their orders after buying?',
          hint: 'e.g., tracking link by email, or a full order status page',
          derivedRequirementPrefix: 'Order tracking',
          alreadyProvided: (t) => /\b(track(ing)? (their )?orders?|order status)\b/.test(t),
        },
        {
          category: 'Shipping',
          question: 'Where will you ship orders (local, nationwide, or worldwide)?',
          hint: 'e.g., US only with flat-rate shipping',
          derivedRequirementPrefix: 'Shipping regions',
          alreadyProvided: (t) => /\b(worldwide|international|nationwide|local delivery|ship to)\b/.test(t),
        },
        {
          category: 'Guest Checkout',
          question: 'Can shoppers buy as a guest, or should they create an account first?',
          hint: 'e.g., guest checkout allowed for faster buying',
          derivedRequirementPrefix: 'Checkout account policy',
          alreadyProvided: (t) => /\b(guest checkout|mandatory account|create an account)\b/.test(t),
        },
        {
          category: 'Returns & Exchanges',
          question: 'Do you want to display return, refund, or exchange rules on product pages?',
          hint: 'e.g., 30-day returns on unused items',
          derivedRequirementPrefix: 'Return policy',
          alreadyProvided: (t) => /\b(return policy|refund policy|exchange)\b/.test(t),
        },
      ],
    };
  }

  // 5. Clinic / Dental / Therapy / Healthcare
  if (/\b(clinic|doctor|dental|dentist|hospital|patient|patients|therapy|therapist|healthcare|medical|pharmacy|counseling|counselling)\b/.test(combined)) {
    return {
      label: 'healthcare or clinic service',
      deliverables: [
        'Doctor or practitioner profiles with specialties',
        'Clear treatment/service descriptions and hours',
        'Simple appointment request or booking flow',
        'Location, parking, and emergency contact details',
        'Privacy-first patient inquiry notes',
      ],
      risks: [
        'Patient health information requires strict privacy rules before storing online.',
        'Urgent symptoms must be directed clearly to emergency care rather than a web form.',
      ],
      functional: [
        'Patients view available treatments and practitioner availability',
        'Patients request or book a visit easily',
        'Staff review incoming appointments and contact patients',
      ],
      nonFunctional: [
        'Accessible, high-contrast reading for patients of all ages',
        'Safe handling of private contact and appointment details',
        'Works reliably on older phones and desktops',
      ],
      decisions: [
        'Confirm whether medical records or lab results will stay outside this first version.',
      ],
      candidateQuestions: [
        {
          category: 'Appointments',
          question: 'Will patients pick an exact open time slot or just send a request to be called back?',
          hint: 'e.g., live calendar slots, or simple request form',
          derivedRequirementPrefix: 'Appointment booking style',
          alreadyProvided: (t) => /\b(callback|call back|live calendar|time slot)\b/.test(t),
        },
        {
          category: 'Visit Type',
          question: 'Do you offer in-person visits, video calls, or both?',
          hint: 'e.g., in-clinic only, or online video consultations too',
          derivedRequirementPrefix: 'Visit format',
          alreadyProvided: (t) => /\b(video call|telehealth|virtual|in-person|in clinic)\b/.test(t),
        },
        {
          category: 'Insurance & Fees',
          question: 'Should you show consultation fees and accepted insurance plans?',
          hint: 'e.g., list accepted insurers and starting prices',
          derivedRequirementPrefix: 'Fees and insurance',
          alreadyProvided: (t) => /\b(insurance|consultation fee|copay|pricing)\b/.test(t),
        },
        {
          category: 'Practitioners',
          question: 'Will patients be booking with one doctor or choosing from multiple specialists?',
          hint: 'e.g., 1 dentist, or 5 doctors across departments',
          derivedRequirementPrefix: 'Number of practitioners',
          alreadyProvided: (t) => /\b(one doctor|multiple doctors|team of doctors|specialists)\b/.test(t),
        },
        {
          category: 'Patient Forms',
          question: 'Do patients need to fill out intake paperwork online before arriving?',
          hint: 'e.g., basic contact details only, or health history form',
          derivedRequirementPrefix: 'Intake forms',
          alreadyProvided: (t) => /\b(intake form|paperwork|medical history|patient form)\b/.test(t),
        },
      ],
    };
  }

  // 6. Education / Tutoring / Coaching / Courses
  if (/\b(school|tutor|tutoring|course|courses|lesson|lessons|learning|coaching|coach|academy|students?|teachers?|classes?|workshop|training)\b/.test(combined)) {
    return {
      label: 'learning or coaching platform',
      deliverables: [
        'Course or class overview pages with schedule and level',
        'Student sign-up or enrollment flow',
        'Lesson materials or session tracking area',
        'Instructor profile and teaching approach summary',
        'Clear pricing or membership comparison',
      ],
      risks: [
        'Video hosting, quizzes, and certificates quickly add complexity if not scoped carefully.',
        'Student progress expectations should be agreed before building.',
      ],
      functional: [
        'Students explore available courses or tutoring options',
        'Students enroll or book sessions smoothly',
        'Instructors organize lessons or manage student lists',
      ],
      nonFunctional: [
        'Easy to follow on phones, tablets, and laptops',
        'Clear reading layout for long lessons or schedules',
        'Simple navigation for both students and instructors',
      ],
      decisions: [
        'Confirm whether content is live sessions, pre-recorded videos, or a mix of both.',
      ],
      candidateQuestions: [
        {
          category: 'Teaching Format',
          question: 'Will classes be live video/in-person sessions, pre-recorded lessons, or both?',
          hint: 'e.g., self-paced recorded videos, or live 1-on-1 tutoring',
          derivedRequirementPrefix: 'Teaching format',
          alreadyProvided: (t) => /\b(pre-recorded|self-paced|live session|1-on-1|one-on-one|recorded video)\b/.test(t),
        },
        {
          category: 'Students',
          question: 'Who are the learners (kids, college students, or working adults)?',
          hint: 'Helps tailor tone, privacy rules, and parent involvement',
          derivedRequirementPrefix: 'Target learners',
          alreadyProvided: (t) => /\b(kids|children|parents|college|adults|professionals|beginners)\b/.test(t),
        },
        {
          category: 'Pricing',
          question: 'How will students pay (free, one-time course fee, or monthly membership)?',
          hint: 'e.g., $49 one-time per course, or monthly subscription',
          derivedRequirementPrefix: 'Pricing model',
          alreadyProvided: (t) => /\b(subscription|monthly|one-time|free course|per hour|hourly rate)\b/.test(t),
        },
        {
          category: 'Progress & Certificates',
          question: 'Do students need quizzes, homework uploads, or completion certificates?',
          hint: 'e.g., just watch lessons, or earn a certificate at the end',
          derivedRequirementPrefix: 'Progress features',
          alreadyProvided: (t) => /\b(quiz|quizzes|certificate|homework|assignment)\b/.test(t),
        },
        {
          category: 'Instructors',
          question: 'Will there be one teacher or multiple instructors adding lessons?',
          hint: 'e.g., solo tutor, or a team of 10 teachers',
          derivedRequirementPrefix: 'Instructor setup',
          alreadyProvided: (t) => /\b(solo|one teacher|multiple instructors|several teachers)\b/.test(t),
        },
      ],
    };
  }

  // 7. Fitness / Gym / Yoga / Personal Training
  if (/\b(gym|fitness|workout|workouts|yoga|pilates|trainer|nutrition|diet|exercise|habit|wellness|running|sports)\b/.test(combined)) {
    return {
      label: 'fitness or wellness app',
      deliverables: [
        'Class schedule or workout plan view',
        'Member sign-up and goal tracking screen',
        'Trainer or studio introduction and pricing options',
        'Progress history view so users see consistency',
        'Mobile-first interface designed for quick daily use',
      ],
      risks: [
        'Syncing wearables like Apple Watch or Fitbit adds extra setup time if needed at launch.',
        'Users stop returning if daily logging takes too many taps.',
      ],
      functional: [
        'Users choose a workout, class, or daily habit to follow',
        'Users mark sessions done and review progress over time',
        'Admins or trainers update schedules or plans',
      ],
      nonFunctional: [
        'Large, easy-to-tap buttons during workouts',
        'Works reliably on phones with spotty gym Wi-Fi',
        'Clean progress summaries without clutter',
      ],
      decisions: [
        'Decide whether wearable device syncing waits for a future version.',
      ],
      candidateQuestions: [
        {
          category: 'Training Style',
          question: 'Is this for in-person studio classes, home workouts, or personal coaching?',
          hint: 'e.g., booking studio yoga classes, or solo gym tracking',
          derivedRequirementPrefix: 'Fitness format',
          alreadyProvided: (t) => /\b(in-person|studio class|home workout|personal coaching|solo)\b/.test(t),
        },
        {
          category: 'Memberships',
          question: 'Do members pay per class, buy a monthly plan, or use it for free?',
          hint: 'e.g., monthly membership with a free 7-day trial',
          derivedRequirementPrefix: 'Membership model',
          alreadyProvided: (t) => /\b(free|monthly plan|membership|per class|pass)\b/.test(t),
        },
        {
          category: 'Progress Tracking',
          question: 'What exact progress should users log (reps, weight, streaks, or calories)?',
          hint: 'e.g., just daily streaks, or sets/reps per exercise',
          derivedRequirementPrefix: 'Tracked metrics',
          alreadyProvided: (t) => /\b(calories|streak|streaks|weight|reps|steps|log meals)\b/.test(t),
        },
        {
          category: 'Reminders',
          question: 'Do you want daily reminders to help users stay consistent?',
          hint: 'e.g., morning reminder notification or email check-in',
          derivedRequirementPrefix: 'Reminder alerts',
          alreadyProvided: (t) => /\b(reminder|reminders|daily notification|alert)\b/.test(t),
        },
        {
          category: 'Devices',
          question: 'Does it need to work as a phone app install or is a mobile-friendly website enough?',
          hint: 'e.g., website first to launch faster',
          derivedRequirementPrefix: 'Device target',
          alreadyProvided: (t) => /\b(ios|android|web only|mobile web|app store)\b/.test(t),
        },
      ],
    };
  }

  // 8. Real Estate / Property / Rentals
  if (/\b(real estate|property|properties|apartment|apartments|house|houses|rental|rentals|broker|realtor|tenant|landlord|lease|listing|listings)\b/.test(combined)) {
    return {
      label: 'property or rental platform',
      deliverables: [
        'Property listing cards with photos, price, and neighborhood',
        'Search and filters (location, budget, bedrooms, type)',
        'Individual property page with details and inquiry form',
        'Agent or landlord contact flow',
        'Simple area to add, edit, or mark listings rented/sold',
      ],
      risks: [
        'Outdated listings that are already sold or rented quickly lose visitor trust.',
        'Map views and address lookup need clear region boundaries.',
      ],
      functional: [
        'Visitors search and filter available properties',
        'Visitors view full photo galleries and schedule a viewing',
        'Owners or agents update listing status when filled',
      ],
      nonFunctional: [
        'Fast loading photo galleries on mobile phones',
        'Clean price and room comparisons across listings',
        'Easy contact button on every property page',
      ],
      decisions: [
        'Confirm whether outside landlords can submit listings or only your internal team.',
      ],
      candidateQuestions: [
        {
          category: 'Listing Type',
          question: 'Are these properties for sale, long-term rent, short stays, or both?',
          hint: 'e.g., residential apartments for monthly rent only',
          derivedRequirementPrefix: 'Listing type',
          alreadyProvided: (t) => /\b(for sale|short stay|short-term|long-term|monthly rent|vacation rental)\b/.test(t),
        },
        {
          category: 'Who Adds Listings',
          question: 'Will only your team post properties, or can outside owners/agents list too?',
          hint: 'e.g., only our agency team, or an open marketplace',
          derivedRequirementPrefix: 'Listing ownership',
          alreadyProvided: (t) => /\b(marketplace|outside owners?|landlords? post|only our team|internal agents?)\b/.test(t),
        },
        {
          category: 'Viewings',
          question: 'Should visitors book a visit time online or simply leave a phone/email inquiry?',
          hint: 'e.g., pick a viewing date, or send a quick message',
          derivedRequirementPrefix: 'Viewing requests',
          alreadyProvided: (t) => /\b(schedule a viewing|book a tour|inquiry form|call back)\b/.test(t),
        },
        {
          category: 'Filters & Maps',
          question: 'Which details matter most when searching (area, price, bedrooms, pet-friendly)?',
          hint: 'List the top 3-4 filters visitors will use first',
          derivedRequirementPrefix: 'Search filters',
          alreadyProvided: (t) => /\b(bedrooms|pet-friendly|furnished|square feet|neighborhood)\b/.test(t),
        },
        {
          category: 'Payments',
          question: 'Will rent, deposits, or booking fees be paid online or handled offline?',
          hint: 'e.g., handled offline after signing, or paid on the site',
          derivedRequirementPrefix: 'Property payments',
          alreadyProvided: (t) => /\b(pay rent online|security deposit|offline payment)\b/.test(t),
        },
      ],
    };
  }

  // 9. SaaS / Client Portal / Dashboard / Agency Workflow
  if (/\b(dashboard|saas|analytics|crm|portal|admin|platform|workflow|automation|intake|approval|onboarding|workspace|inventory|erp|tracking)\b/.test(combined)) {
    return {
      label: 'workspace or portal',
      deliverables: [
        'Simple navigation map showing each main page',
        'Role access outline (who can view, edit, or approve)',
        'Main workspace screen designs for daily tasks',
        'Status updates, file uploads, or export rules as needed',
        'Launch checklist and handoff notes',
      ],
      risks: [
        'Unclear permissions between staff and clients often cause rework later.',
        'Adding too many reports in version one can delay launch.',
      ],
      functional: [
        'Authorized people sign in and complete their main tasks cleanly',
        'Records stay organized with clear statuses and search',
        'Teams review updates or export summaries when needed',
      ],
      nonFunctional: [
        'Fast loading and clear contrast on long work sessions',
        'Safe handling of private files and account access',
        'Simple enough for new clients to use without a manual',
      ],
      decisions: [
        'Confirm who approves final updates inside the workspace.',
        'Decide which notifications go by email versus inside the app only.',
      ],
      candidateQuestions: [
        {
          category: 'People & Roles',
          question: 'Which types of people will use this (for example, team staff, managers, and clients)?',
          hint: 'Briefly say what each group should be allowed to see or change',
          derivedRequirementPrefix: 'User roles',
          alreadyProvided: (t) => /\b(admin|admins|managers?|staff|editors?|viewers?|only our team)\b/.test(t),
        },
        {
          category: 'Existing Info',
          question: 'Are you moving existing records from spreadsheets or another tool, or starting fresh?',
          hint: 'e.g., starting fresh, or importing client sheets from Excel/Google Sheets',
          derivedRequirementPrefix: 'Starting data',
          alreadyProvided: (t) => /\b(starting fresh|from scratch|import csv|spreadsheet|excel|migrate)\b/.test(t),
        },
        {
          category: 'File Uploads',
          question: 'What kinds of files do people need to upload, and roughly how large can they be?',
          hint: 'e.g., logos, PDFs, or large video files up to 500 MB',
          derivedRequirementPrefix: 'File upload limits',
          alreadyProvided: (t) => /\b(\d+\s*(mb|gb)|pdf only|image only)\b/.test(t),
        },
        {
          category: 'Notifications',
          question: 'Should users get email alerts when something needs review or changes status?',
          hint: 'e.g., email when a client submits files or approves a step',
          derivedRequirementPrefix: 'Alert preferences',
          alreadyProvided: (t) => /\b(email alert|email notification|slack|whatsapp alert|push notification)\b/.test(t),
        },
        {
          category: 'Connected Tools',
          question: 'Does this need to connect with any tools you already use (like Google Drive, Slack, or billing)?',
          hint: 'List only the must-have connections for day one',
          derivedRequirementPrefix: 'Tool connections',
          alreadyProvided: (t) => /\b(google drive|slack|zapier|quickbooks|hubspot|no integrations)\b/.test(t),
        },
        {
          category: 'First Version Goal',
          question: 'When would you like to launch the first working version?',
          hint: 'e.g., within 6 weeks, or before next quarter starts',
          derivedRequirementPrefix: 'Target launch window',
          alreadyProvided: (t) => /\b(\d+\s*(weeks?|months?|days?)|next month|launch date|deadline|quarter)\b/.test(t),
        },
      ],
    };
  }

  // 10. Event / Wedding / Ticketing / Photography / Portfolio
  if (/\b(event|events|wedding|concert|conference|ticket|tickets|rsvp|photography|photographer|portfolio|studio|gallery|podcast|video)\b/.test(combined)) {
    return {
      label: 'creative or event project',
      deliverables: [
        'Clean showcase layout tailored to your style',
        'Schedule, package, or selected work pages',
        'Direct inquiry, RSVP, or ticket flow',
        'Mobile-friendly viewing experience',
        'Content checklist (copy, photos, and final details)',
      ],
      risks: [
        'High-resolution media can slow down page loads if not compressed.',
        'Waiting on final photos or schedule copy is the most common launch delay.',
      ],
      functional: [
        'Visitors browse work, event details, or packages effortlessly',
        'Visitors take the main action (book, RSVP, buy ticket, or contact)',
        'Owner updates dates, galleries, or availability cleanly',
      ],
      nonFunctional: [
        'Crisp visual presentation on phones and large monitors',
        'Fast loading images and clean readability',
        'Easy sharing via social links and messages',
      ],
      decisions: [
        'Confirm who supplies the final photos, videos, and written copy.',
      ],
      candidateQuestions: [
        {
          category: 'Main Visitor Action',
          question: `What is the main thing visitors should do on "${subject}" (book you, RSVP, buy tickets, or message you)?`,
          hint: 'Pick the single most important outcome',
          derivedRequirementPrefix: 'Primary visitor goal',
          alreadyProvided: (t) => /\b(rsvp|buy ticket|inquire|contact form|request a quote|book a call)\b/.test(t),
        },
        {
          category: 'Photos & Media',
          question: 'Are your final photos, videos, or audio files already ready to use?',
          hint: 'e.g., ready in a folder, or still being shot/edited',
          derivedRequirementPrefix: 'Media readiness',
          alreadyProvided: (t) => /\b(assets? (are )?ready|photos? ready|no photos yet)\b/.test(t),
        },
        {
          category: 'Packages & Pricing',
          question: 'Do you want to display prices and packages openly or only share them after someone reaches out?',
          hint: 'e.g., show starting prices, or custom quotes only',
          derivedRequirementPrefix: 'Pricing visibility',
          alreadyProvided: (t) => /\b(custom quote|show prices|starting at|hide pricing|ticket price)\b/.test(t),
        },
        {
          category: 'Dates & Updates',
          question: 'Will you need to add new dates, albums, or episodes yourself regularly?',
          hint: 'e.g., updated every week, or rarely changed after launch',
          derivedRequirementPrefix: 'Content update frequency',
          alreadyProvided: (t) => /\b(weekly|monthly|self-edit|cms|update regularly)\b/.test(t),
        },
        {
          category: 'Target Date',
          question: 'Is there a firm event date or launch deadline we need to hit?',
          hint: 'e.g., live 3 weeks before the event opens',
          derivedRequirementPrefix: 'Deadline',
          alreadyProvided: (t) => /\b(\d+\s*(weeks?|months?|days?)|deadline|launch date|by (january|february|march|april|may|june|july|august|september|october|november|december))\b/.test(t),
        },
      ],
    };
  }

  // 11. Completely Novel / Custom Subject Fallback — builds genuinely topic-grounded questions using extracted subject phrases!
  const focusLabel = secondaryTerm
    ? `${primaryTerm} and ${secondaryTerm}`
    : primaryTerm;

  return {
    label: `${primaryTerm} project`,
    deliverables: [
      `Clear scope summary tailored to "${subject}"`,
      `Step-by-step user flow for core ${primaryTerm} tasks`,
      'Main screen or section layout plan',
      'Review milestones and feedback checkpoints',
      'Launch checklist covering phones and desktops',
    ],
    risks: [
      `Key details about how people use "${subject}" are still open and could shift scope.`,
      'Missing content, examples, or late feedback can push back the target finish date.',
    ],
    functional: [
      `Visitors clearly understand what "${subject}" offers`,
      `Users complete the main ${focusLabel} action smoothly`,
      'Clear confirmation when someone submits or saves details',
    ],
    nonFunctional: [
      'Works cleanly on both phones and computers',
      'Easy to read with simple everyday labels',
      'Straightforward to update later as needs grow',
    ],
    decisions: [
      `Confirm who will give final approval for "${subject}".`,
      'Agree on what must be in the first version versus saved for later.',
    ],
    candidateQuestions: [
      {
        category: 'Who Uses It',
        question: `Who will use "${subject}" most often, and do they need their own login?`,
        hint: 'e.g., anyone visiting publicly, or registered members only',
        derivedRequirementPrefix: 'Audience and login',
        alreadyProvided: (t) => /\b(login|sign in|public|members only|no account)\b/.test(t),
      },
      {
        category: 'Main Feature',
        question: `What is the single most important thing someone should be able to do with ${focusLabel}?`,
        hint: 'Describe the main step from start to finish in plain words',
        derivedRequirementPrefix: 'Most important task',
        alreadyProvided: () => false,
      },
      {
        category: 'Payments or Free',
        question: `Will people pay to use "${subject}", or is it completely free?`,
        hint: 'e.g., free to use, one-time payment, or monthly fee',
        derivedRequirementPrefix: 'Payment expectation',
        alreadyProvided: (t) => /\b(free|paid|payment|payments|subscription|price|pricing|fee)\b/.test(t),
      },
      {
        category: 'Content & Examples',
        question: 'Do you already have examples, text, or branding you want this to follow?',
        hint: 'e.g., existing logo and notes ready, or starting from a blank slate',
        derivedRequirementPrefix: 'Existing content and style',
        alreadyProvided: (t) => /\b(logo|brand guidelines|existing content|already have copy)\b/.test(t),
      },
      {
        category: 'Phone vs Computer',
        question: 'Will people mostly open this on a phone or on a computer?',
        hint: 'e.g., mostly phones on the go, or desktop work at an office',
        derivedRequirementPrefix: 'Primary device',
        alreadyProvided: (t) => /\b(phone only|mobile first|desktop only|on a computer|tablet)\b/.test(t),
      },
      {
        category: 'Timing',
        question: `When do you hope to have the first version of "${subject}" ready to share?`,
        hint: 'e.g., in 4 weeks, or no strict deadline yet',
        derivedRequirementPrefix: 'Target timing',
        alreadyProvided: (t) => /\b(\d+\s*(weeks?|months?|days?)|deadline|no rush|asap|by next)\b/.test(t),
      },
    ],
  };
}

function selectDynamicQuestions(
  title: string,
  description: string,
  profile: ProjectAnalysisProfile
): ClarificationQuestion[] {
  const lower = `${title} ${description}`.toLowerCase();
  const desiredCount = targetQuestionCount(title, description);

  // Exclude questions whose answer is already clearly given in the user's original input
  const unanswered = profile.candidateQuestions.filter(
    (candidate) => !candidate.alreadyProvided?.(lower)
  );

  // Guarantee at least 3 useful questions even if user wrote a very thorough prompt
  const sourcePool =
    unanswered.length >= 3
      ? unanswered
      : [
          ...unanswered,
          ...profile.candidateQuestions.filter((c) => !unanswered.includes(c)),
        ];

  return sourcePool.slice(0, Math.min(6, Math.max(3, desiredCount))).map((q) => ({
    id: generateId('q'),
    category: q.category,
    question: q.question,
    hint: q.hint,
    derivedRequirementPrefix: q.derivedRequirementPrefix,
    answer: '',
    status: 'pending',
  }));
}

function extractSentences(description: string): string[] {
  return description
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 12);
}

function estimateComplexity(description: string): {
  level: ComplexityLevel;
  rationale: string;
} {
  const lower = description.toLowerCase();
  const signalMatches = [
    /\b(payment|payments|stripe|billing|subscription|checkout)\b/,
    /\b(auth|login|role|roles|permission|permissions|admin|staff)\b/,
    /\b(api|integrate|integration|sync|webhook|erp|crm|connect)\b/,
    /\b(mobile|ios|android|offline|tracking|gps|map)\b/,
    /\b(analytics|report|reports|dashboard|export)\b/,
    /\b(multi|multiple|marketplace|real-time|chat|kitchens|branches)\b/,
  ].filter((re) => re.test(lower)).length;

  if (signalMatches >= 3 || description.length > 420) {
    return {
      level: 'High',
      rationale:
        'Demo estimate based on several connected features (such as accounts, payments, or multiple user groups) in your description.',
    };
  }
  if (signalMatches >= 1 || description.length > 150) {
    return {
      level: 'Medium',
      rationale:
        'Demo estimate reflecting moderate scope that benefits from answering the follow-up questions before starting.',
    };
  }
  return {
    level: 'Low',
    rationale:
      'Demo estimate based on a short initial description. Scope may grow once missing details are answered.',
  };
}

/**
 * Step 1 Local Prototype AI Service.
 * Dynamically analyses the user's title and description to produce context-specific,
 * everyday-English questions without calling external APIs.
 * Replace with GeminiBriefService (via server proxy) in Step 2.
 */
export class MockAIService implements IAIService {
  readonly isPrototype = true;
  readonly providerLabel = 'Local Prototype Engine (Step 1 Demo)';

  async analyseRequest(input: CreateBriefInput, projectId: string): Promise<Brief> {
    await wait(600);
    const now = new Date().toISOString();
    const title = input.title.trim();
    const originalRequest = input.description.trim();
    const profile = analyseProjectContext(title, originalRequest);
    const sentences = extractSentences(originalRequest);

    const confirmedRequirements: RequirementItem[] = [
      {
        id: generateId('req'),
        text: `Project title and core focus: "${title}".`,
        priority: 'High',
        source: 'original',
      },
    ];

    sentences.slice(0, 3).forEach((sentence, idx) => {
      const cleaned = sentence.replace(/\s+/g, ' ').replace(/[.!?]+$/, '');
      confirmedRequirements.push({
        id: generateId('req'),
        text: `Requested directly by user: ${cleaned}.`,
        priority: idx === 0 ? 'High' : 'Medium',
        source: 'original',
      });
    });

    const unclearRequirements: UnclearItem[] = [
      {
        id: generateId('unc'),
        text: 'Target launch timeline, milestones, and budget limits are not yet confirmed.',
        priority: 'High',
        resolved: false,
      },
      {
        id: generateId('unc'),
        text: 'Clear measure of success once launched still needs agreement.',
        priority: 'Medium',
        resolved: false,
      },
      {
        id: generateId('unc'),
        text: `Phase one features for this ${profile.label} should be separated from future ideas.`,
        priority: 'High',
        resolved: false,
      },
    ];

    const decisionsStillNeeded: DecisionItem[] = profile.decisions.map((text, idx) => ({
      id: generateId('dec'),
      text,
      priority: idx === 0 ? 'High' : 'Medium',
      resolved: false,
    }));

    const deliverablesChecklist: ChecklistItem[] = profile.deliverables.map((text, idx) => ({
      id: generateId('chk'),
      text,
      completed: false,
      priority: idx < 2 ? 'High' : 'Medium',
    }));

    const questionsToAskClient = selectDynamicQuestions(title, originalRequest, profile);
    const complexity = estimateComplexity(`${title} ${originalRequest}`);

    const changeSummaries: ChangeSummaryEntry[] = [
      {
        id: generateId('chg'),
        timestamp: now,
        type: 'added',
        description: `Initial prototype analysis created for "${title}" (${profile.label}) with ${confirmedRequirements.length} confirmed requirement(s) and ${questionsToAskClient.length} tailored question(s).`,
      },
    ];

    const brief: Brief = {
      id: generateId('brf'),
      projectId,
      title,
      status: 'Initial Analysis',
      workflowStep: 'clarify',
      originalRequest,
      confirmedRequirements,
      unclearRequirements,
      decisionsStillNeeded,
      deliverablesChecklist,
      questionsToAskClient,
      changeSummaries,
      insights: {
        projectSummary: `A structured draft brief for "${title}" framed as a ${profile.label}. Details stated directly in your request are kept as confirmed; missing items are listed separately as questions to ask.`,
        estimatedComplexity: complexity.level,
        complexityRationale: complexity.rationale,
        potentialRisks: profile.risks,
        functionalRequirements: profile.functional,
        nonFunctionalRequirements: profile.nonFunctional,
        isDemoEstimate: true,
      },
      finalBriefNotes: '',
      isDemoGenerated: true,
      createdAt: now,
      updatedAt: now,
    };

    brief.status = computeBriefStatus(brief);
    return brief;
  }

  async updateBriefWithAnswers(
    brief: Brief,
    updatedQuestions: ClarificationQuestion[]
  ): Promise<Brief> {
    await wait(450);
    const now = new Date().toISOString();

    const previousById = new Map(
      brief.questionsToAskClient.map((q) => [q.id, q])
    );

    const nextQuestions: ClarificationQuestion[] = updatedQuestions.map((q) => {
      const trimmed = q.answer.trim();
      return {
        ...q,
        answer: trimmed,
        status: trimmed.length > 0 ? 'answered' : 'pending',
      };
    });

    const nextConfirmed = [...brief.confirmedRequirements];
    const newChanges: ChangeSummaryEntry[] = [];

    for (const q of nextQuestions) {
      const prev = previousById.get(q.id);
      const prevAnswer = prev?.answer.trim() ?? '';

      if (q.status === 'answered' && q.answer !== prevAnswer) {
        const prefix = q.derivedRequirementPrefix ?? q.category;
        const requirementText = `${prefix}: ${q.answer}`;

        const existingIndex = nextConfirmed.findIndex(
          (r) => r.relatedQuestionId === q.id
        );
        if (existingIndex >= 0) {
          nextConfirmed[existingIndex] = {
            ...nextConfirmed[existingIndex],
            text: requirementText,
          };
          newChanges.push({
            id: generateId('chg'),
            timestamp: now,
            type: 'updated',
            description: `Updated confirmed requirement for "${q.category}".`,
          });
        } else {
          nextConfirmed.push({
            id: generateId('req'),
            text: requirementText,
            priority: 'High',
            source: 'clarification',
            relatedQuestionId: q.id,
          });
          newChanges.push({
            id: generateId('chg'),
            timestamp: now,
            type: 'added',
            description: `Added confirmed requirement from "${q.category}": "${q.answer}".`,
          });
        }
      } else if (q.status === 'pending' && prev?.status === 'answered' && prevAnswer) {
        newChanges.push({
          id: generateId('chg'),
          timestamp: now,
          type: 'updated',
          description: `Cleared answer for "${q.category}" and marked it back as pending.`,
        });
      }
    }

    // Only resolve unclear items that directly match answered question topics.
    const answeredLabels = nextQuestions
      .filter((q) => q.status === 'answered')
      .map((q) => `${q.category} ${q.question}`.toLowerCase());

    const hasTimingAnswer = answeredLabels.some((text) =>
      /\b(timeline|deadline|launch|timing|when)\b/.test(text)
    );
    const hasScopeAnswer = answeredLabels.some((text) =>
      /\b(feature|features|first version|scope|must be|ordering|booking|products|roles)\b/.test(text)
    );
    const hasSuccessAnswer = answeredLabels.some((text) =>
      /\b(success|main visitor action|most important)\b/.test(text)
    );

    const nextUnclear = brief.unclearRequirements.map((item) => {
      const lower = item.text.toLowerCase();
      const nowResolved =
        item.resolved ||
        (hasTimingAnswer && /\b(timeline|milestones|budget)\b/.test(lower)) ||
        (hasScopeAnswer && /\bphase one features\b/.test(lower)) ||
        (hasSuccessAnswer && /\bmeasure of success\b/.test(lower));

      if (nowResolved && !item.resolved) {
        newChanges.push({
          id: generateId('chg'),
          timestamp: now,
          type: 'resolved',
          description: `Marked unclear item as addressed: "${item.text}".`,
        });
      }
      return { ...item, resolved: nowResolved };
    });

    const pendingCount = nextQuestions.filter((q) => q.status === 'pending').length;
    if (newChanges.length === 0) {
      newChanges.push({
        id: generateId('chg'),
        timestamp: now,
        type: 'updated',
        description: `Saved answers. ${pendingCount} question(s) remain pending.`,
      });
    } else if (pendingCount > 0) {
      newChanges.push({
        id: generateId('chg'),
        timestamp: now,
        type: 'updated',
        description: `${pendingCount} unanswered question(s) remain pending.`,
      });
    }

    const updated: Brief = {
      ...brief,
      // Explicitly preserve originalRequest verbatim and keep existing manual edits untouched
      originalRequest: brief.originalRequest,
      confirmedRequirements: nextConfirmed,
      unclearRequirements: nextUnclear,
      questionsToAskClient: nextQuestions,
      changeSummaries: [...newChanges, ...brief.changeSummaries],
      workflowStep: 'update',
      updatedAt: now,
    };

    updated.status = computeBriefStatus(updated);
    return updated;
  }

  async generateFinalBrief(brief: Brief): Promise<Brief> {
    await wait(500);
    const now = new Date().toISOString();
    const pendingCount = brief.questionsToAskClient.filter(
      (q) => q.status === 'pending' || !q.answer.trim()
    ).length;
    const unresolvedDecisions = brief.decisionsStillNeeded.filter(
      (d) => !d.resolved
    ).length;

    const noteParts: string[] = [
      `This final brief snapshot for "${brief.title}" includes ${brief.confirmedRequirements.length} confirmed requirement(s) and ${brief.deliverablesChecklist.length} deliverable item(s).`,
      'The Original Request remains preserved verbatim.',
    ];

    if (pendingCount > 0) {
      noteParts.push(
        `${pendingCount} client question(s) are still pending and should be confirmed before work starts.`
      );
    }
    if (unresolvedDecisions > 0) {
      noteParts.push(
        `${unresolvedDecisions} open decision(s) remain listed under "Decisions Still Needed".`
      );
    }

    const entry: ChangeSummaryEntry = {
      id: generateId('chg'),
      timestamp: now,
      type: 'finalized',
      description: `Final brief assembled (${pendingCount} question(s) pending, ${unresolvedDecisions} decision(s) open).`,
    };

    return {
      ...brief,
      originalRequest: brief.originalRequest,
      workflowStep: 'final',
      status: 'Final Brief Ready',
      finalBriefNotes: noteParts.join(' '),
      changeSummaries: [entry, ...brief.changeSummaries],
      updatedAt: now,
    };
  }
}
