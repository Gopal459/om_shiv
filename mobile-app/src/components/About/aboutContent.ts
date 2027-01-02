export interface AboutStatItem {
  value: string;
  label: string;
  sub: string;
}

export interface AboutStrengthItem {
  id: string;
  emoji: string;
  title: string;
  titleHi: string;
  desc: string;
}

export interface AboutMilestoneItem {
  year: string;
  title: string;
  desc: string;
}

export interface AboutPageContent {
  headerTitle: string;
  heroPill: string;
  heroTitlePrefix: string;
  heroTitleAccent: string;
  heroSubtitle: string;
  ctaExplore: string;
  ctaContact: string;
  stats: AboutStatItem[];
  mission: {
    title: string;
    body: string;
    bullets: string[];
  };
  vision: {
    title: string;
    body: string;
    bullets: string[];
  };
  strengthsBadge: string;
  strengthsHeading: string;
  strengthsSubtitle: string;
  coreStrengths: AboutStrengthItem[];
  milestonesEyebrow: string;
  milestonesHeading: string;
  milestones: AboutMilestoneItem[];
  bottomCtaTitle: string;
  bottomCtaSubtitle: string;
  bottomCtaPrimary: string;
  bottomCtaSecondary: string;
}

/**
 * Exact 1:1 mirror of website /about (frontend/student-app/src/app/(routes)/about/AboutClient.tsx)
 */
export const getAboutPageContent = (isHi = false): AboutPageContent => ({
  headerTitle: isHi ? 'हमारे बारे में' : 'About Us',
  heroPill: isHi
    ? 'राजस्थान से सिलेक्शन तक! • Prepare Smart. Get Selected.'
    : 'From Preparation to Selection! • Prepare Smart. Get Selected.',
  heroTitlePrefix: 'About propira: ',
  heroTitleAccent: isHi
    ? '5 लाख+ अभ्यर्थियों का विश्वसनीय साथी'
    : 'Trusted Partner of 5 Lakh+ Aspirants',
  heroSubtitle: isHi
    ? 'propira राजस्थान की सबसे समर्पित और विश्वसनीय ऑनलाइन टेस्ट सीरीज व मूल्यांकन पोर्टल है। हमारा उद्देश्य राज्य के प्रत्येक कोने में बैठे सरकारी नौकरी के आकांक्षी को प्रामाणिक, त्रुटिहीन और उच्च कोटि की टेस्ट सीरीज उपलब्ध कराना है।'
    : "propira is Rajasthan's premier online test series and assessment portal, dedicated to providing high-quality, authentic mock tests for competitive exams.",
  ctaExplore: isHi ? 'एक्सप्लोर टेस्ट सीरीज' : 'Explore Test Series',
  ctaContact: isHi ? 'संपर्क करें' : 'Contact Us',
  stats: [
    {
      value: '5,00,000+',
      label: isHi ? 'पंजीकृत अभ्यर्थी' : 'Registered Aspirants',
      sub: isHi ? '50 जिलों में' : 'Across 50 Districts',
    },
    {
      value: '1,200+',
      label: isHi ? 'मॉक टेस्ट और क्विज़' : 'Mock Tests & Quizzes',
      sub: isHi ? 'RPSC व RSSB पैटर्न' : 'RPSC & RSSB Pattern',
    },
    {
      value: '98.6%',
      label: isHi ? 'सिलेबस मिलान दर' : 'Syllabus Match Rate',
      sub: isHi ? 'विशेषज्ञों द्वारा सत्यापित' : 'Verified by Experts',
    },
    {
      value: '4.8 ★',
      label: isHi ? 'औसत रेटिंग' : 'Average Rating',
      sub: isHi ? '35,000+ समीक्षाएं' : '35,000+ Reviews',
    },
  ],
  mission: {
    title: isHi ? 'हमारा मिशन' : 'Our Mission',
    body: isHi
      ? 'राजस्थान के दूर-दराज के गांवों और ढाणियों में रहने वाले अभ्यर्थियों तक उच्चतम गुणवत्ता वाली, पूरी तरह से अद्यतन और प्रामाणिक टेस्ट सीरीज पहुंचाना। कोचिंग के भारी-भरकम खर्च के बिना हर छात्र को वास्तविक परीक्षा जैसी परिस्थिति में अभ्यास करने का अवसर देना।'
      : 'Delivering the highest quality, authentic and up-to-date test series to aspirants across every village and town. Empowering every student to practice in real exam-like conditions without exorbitant coaching fees.',
    bullets: [
      isHi
        ? '100% प्रामाणिक आरपीएससी एवं आरएसएसबी परीक्षा पैटर्न'
        : '100% Authentic RPSC & RSSB Exam Pattern',
      isHi
        ? 'सटीक उत्तर व्याख्या व शॉर्ट ट्रिक्स'
        : 'Accurate Explanations & Short Tricks',
    ],
  },
  vision: {
    title: isHi ? 'हमारा विज़न' : 'Our Vision',
    body: isHi
      ? 'राजस्थान का सर्वाधिक विश्वसनीय डिजिटल परीक्षा मूल्यांकन केंद्र बनना। हम केवल प्रश्न नहीं देते, बल्कि डेटा-संचालित एनालिटिक्स के माध्यम से छात्र को उसकी कमजोरियों से अवगत कराकर अंतिम चयन सूची में उसका नाम सुनिश्चित करते हैं।'
      : "To be Rajasthan's most trusted digital exam preparation platform. Beyond questions, we provide data-driven analytics to identify learning gaps and secure final selection.",
    bullets: [
      isHi
        ? 'राज्य स्तरीय लाइव रैंक और परसेंटाइल तुलना'
        : 'State-Level Live Rank & Percentile Comparison',
      isHi
        ? 'समय प्रबंधन और निगेटिव मार्किंग रोकथाम तकनीक'
        : 'Time Management & Negative Marking Prevention',
    ],
  },
  strengthsBadge: isHi ? 'propira क्यों चुनें?' : 'Why Choose propira?',
  strengthsHeading: isHi
    ? 'हमारी मुख्य विशेषताएं (Why 5 Lakh+ Aspirants Trust Us)'
    : 'Our Core Strengths (Why 5 Lakh+ Aspirants Trust Us)',
  strengthsSubtitle: isHi
    ? 'नवीनतम परीक्षा मानकों पर आधारित तकनीकी और शैक्षणिक उत्कृष्टता'
    : 'Academic excellence and technical prowess aligned with the latest exam standards',
  coreStrengths: [
    {
      id: 'cbt',
      emoji: '💻',
      title: '100% Real CBT Exam Simulation',
      titleHi: 'वास्तविक परीक्षा जैसा कंप्यूटर आधारित टेस्ट',
      desc: isHi
        ? 'राजस्थान लोक सेवा आयोग (RPSC) और कर्मचारी चयन बोर्ड (RSSB) के वास्तविक 5-विकल्प परीक्षा इंटरफेस और निगेटिव मार्किंग के साथ अभ्यास।'
        : 'Practice with real 5-option exam interface and negative marking matching RPSC and RSSB standards.',
    },
    {
      id: 'rank',
      emoji: '📈',
      title: 'State Rank & Percentile Analysis',
      titleHi: 'राज्य स्तरीय रैंक और परसेंटाइल विश्लेषण',
      desc: isHi
        ? 'प्रत्येक टेस्ट के बाद जानें कि आप राजस्थान के 50,000+ अभ्यर्थियों में कहां खड़े हैं। विषयवार ताकत और कमजोरियों का सटीक ग्राफिकल विश्लेषण।'
        : 'Know your standing among 50,000+ Rajasthan aspirants after every test with detailed subject-wise strength and weakness analysis.',
    },
    {
      id: 'experts',
      emoji: '🏅',
      title: 'Created by RAS Officers & Experts',
      titleHi: 'चयनित अधिकारियों और विषय विशेषज्ञों द्वारा निर्मित',
      desc: isHi
        ? 'सभी प्रश्न विगत 15 वर्षों के पैटर्न और नवीनतम राजस्थान अध्ययन, बजट व आर्थिक समीक्षा के आधार पर तैयार किए जाते हैं।'
        : 'All questions curated based on 15 years of exam trends and latest Rajasthan study, budget, and economic surveys.',
    },
    {
      id: 'bilingual',
      emoji: '🌐',
      title: 'Complete Bilingual Content',
      titleHi: 'पूर्णतः द्विभाषी (Hindi & English)',
      desc: isHi
        ? 'प्रत्येक प्रश्न और उसकी विस्तृत व्याख्या हिंदी और अंग्रेजी दोनों भाषाओं में एक क्लिक पर स्विच करने योग्य है।'
        : 'Every question and detailed explanation is seamlessly switchable between Hindi and English with a single click.',
    },
    {
      id: 'daily',
      emoji: '⏱️',
      title: 'Daily GK & Current Affairs Challenge',
      titleHi: 'दैनिक राजस्थान सामान्य ज्ञान एवं समसामयिकी',
      desc: isHi
        ? 'प्रतिदिन 15 नए प्रश्नों की लाइव रैंकिंग क्विज, जिससे आपकी निरंतरता (Consistency) कभी न टूटे।'
        : 'Daily 15-question live ranking quiz to maintain your exam consistency and general awareness.',
    },
    {
      id: 'affordable',
      emoji: '🛡️',
      title: 'Affordable Quality Education',
      titleHi: 'सुलभ और किफायती शिक्षा',
      desc: isHi
        ? 'राजस्थान के हर गांव और ढाणी के छात्र तक मात्र 1-2 रुपये प्रतिदिन के किफायती शुल्क में सर्वोच्च गुणवत्ता की टेस्ट सीरीज।'
        : 'High-quality test series accessible to students in every village and town at an affordable fee of ₹1-2 per day.',
    },
  ],
  milestonesEyebrow: 'OUR GROWTH',
  milestonesHeading: isHi
    ? 'हमारी यात्रा (Our Journey & Milestones)'
    : 'Our Journey & Milestones',
  milestones: [
    {
      year: '2023',
      title: isHi ? 'मंच की शुरुआत' : 'Platform Inception',
      desc: isHi
        ? 'राजस्थान प्रतियोगी परीक्षाओं के लिए 50 दैनिक क्विज और RAS प्रीलिम्स टेस्ट सीरीज के साथ शुरुआत।'
        : 'Started with daily quizzes and RAS Prelims mock series for Rajasthan competitive exams.',
    },
    {
      year: '2024',
      title: isHi ? '1,00,000+ अभ्यर्थी' : '1,00,000+ Aspirants Milestone',
      desc: isHi
        ? 'RSSB CET, REET एवं पटवारी टेस्ट सीरीज का शुभारंभ; 1 लाख से अधिक सक्रिय अभ्यर्थियों का विश्वास।'
        : 'Launched RSSB CET, REET & Patwari test series, winning trust of over 100k active students.',
    },
    {
      year: '2025',
      title: isHi ? 'राज्य स्तरीय सीबीटी इंजन' : 'State-Level CBT Assessment Engine',
      desc: isHi
        ? 'एआई-संचालित परफॉर्मेंस एनालिटिक्स और 5-ऑप्शन ओएमआर सिमुलेशन की सफल शुरुआत।'
        : 'Rolled out AI-driven performance analytics and authentic 5-option OMR simulation.',
    },
    {
      year: '2026',
      title: isHi ? '5,00,000+ मजबूत समुदाय' : '5,00,000+ Strong Community',
      desc: isHi
        ? 'राजस्थान की #1 टेस्ट सीरीज प्लेटफॉर्म के रूप में 25+ राज्य स्तरीय परीक्षाओं की संपूर्ण तैयारी।'
        : "Rajasthan's #1 test preparation platform covering 25+ state-level examinations comprehensively.",
    },
  ],
  bottomCtaTitle: isHi
    ? 'सपनों की सरकारी नौकरी की शुरुआत आज ही करें!'
    : 'Start Your Dream Government Career Today!',
  bottomCtaSubtitle: isHi
    ? 'RPSC RAS, REET, CET, पटवारी व पुलिस परीक्षा की नवीनतम फ्री मॉक टेस्ट सीरीज में भाग लें।'
    : 'Participate in the latest free mock test series for RPSC RAS, REET, CET, Patwari, and Police exams.',
  bottomCtaPrimary: isHi ? 'फ्री टेस्ट शुरू करें →' : 'Start Free Test →',
  bottomCtaSecondary: isHi ? 'डेली क्विज दें' : 'Take Daily Quiz',
});

