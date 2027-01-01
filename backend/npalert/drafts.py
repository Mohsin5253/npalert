"""Borrower message templates in English, Hindi and Marathi.

Fixed wording, filled with the loan's own details. Each draft only *invites* a
conversation. It never promises new terms, because a person has to approve those.
"""
from __future__ import annotations

TEMPLATES = {
    "due_date": {
        "en": "Hello {name}, this is your loan officer. Your next EMI of ₹{emi} on LOAN {loan} is due on the {day}. If paying a few days later would help, we can review moving your due date by up to 10 days. Please call me, or tell me a good time to talk.",
        "hi": "नमस्ते {name} जी, मैं आपका लोन अधिकारी बोल रहा/रही हूँ। LOAN {loan} की अगली किस्त ₹{emi} की तारीख {day} है। अगर कुछ दिन बाद भरना आसान हो, तो हम तारीख 10 दिन तक आगे बढ़ाने पर विचार कर सकते हैं। कृपया मुझे फ़ोन करें या बात करने का सही समय बताएं।",
        "mr": "नमस्कार {name}, मी तुमचा/तुमची कर्ज अधिकारी बोलतोय/बोलतेय. LOAN {loan} चा पुढचा हप्ता ₹{emi} असून तारीख {day} आहे. काही दिवसांनी भरणे सोयीचे असेल, तर तारीख 10 दिवसांपर्यंत पुढे नेण्याचा विचार करता येईल. कृपया मला फोन करा किंवा बोलण्यासाठी सोयीची वेळ सांगा.",
    },
    "field_visit": {
        "en": "Hello {name}, this is your loan officer. I would like to visit you this week to see how your business is doing and to talk about LOAN {loan}. Which day and time suit you?",
        "hi": "नमस्ते {name} जी, मैं आपका लोन अधिकारी बोल रहा/रही हूँ। मैं इस हफ़्ते आपसे मिलकर आपके काम का हाल जानना और LOAN {loan} के बारे में बात करना चाहता/चाहती हूँ। कौन सा दिन और समय ठीक रहेगा?",
        "mr": "नमस्कार {name}, मी तुमचा/तुमची कर्ज अधिकारी बोलतोय/बोलतेय. या आठवड्यात तुम्हाला भेटून व्यवसाय कसा चालला आहे ते जाणून घ्यायचे आहे आणि LOAN {loan} बद्दल बोलायचे आहे. कोणता दिवस आणि वेळ सोयीची आहे?",
    },
    "smaller_emi": {
        "en": "Hello {name}, this is your loan officer. Your EMI on LOAN {loan} is ₹{emi}. If this has become hard to manage, we can review a plan with smaller instalments together. Nothing changes until you agree. When can we talk?",
        "hi": "नमस्ते {name} जी, मैं आपका लोन अधिकारी बोल रहा/रही हूँ। LOAN {loan} की किस्त ₹{emi} है। अगर इसे भरना मुश्किल हो रहा है, तो हम साथ मिलकर छोटी किस्तों पर विचार कर सकते हैं। आपकी सहमति के बिना कुछ नहीं बदलेगा। हम कब बात कर सकते हैं?",
        "mr": "नमस्कार {name}, मी तुमचा/तुमची कर्ज अधिकारी बोलतोय/बोलतेय. LOAN {loan} चा हप्ता ₹{emi} आहे. तो भरणे अवघड जात असेल, तर आपण एकत्र बसून लहान हप्त्यांचा विचार करू शकतो. तुमच्या संमतीशिवाय काहीही बदलणार नाही. आपण कधी बोलू शकतो?",
    },
    "check_in": {
        "en": "Hello {name}, this is your loan officer. Thank you for keeping up with LOAN {loan}. I am calling to ask how business is going and whether you need anything from us before the next EMI on the {day}.",
        "hi": "नमस्ते {name} जी, मैं आपका लोन अधिकारी बोल रहा/रही हूँ। LOAN {loan} की किस्तें भरते रहने के लिए धन्यवाद। मैं जानना चाहता/चाहती हूँ कि काम कैसा चल रहा है, और {day} तारीख की अगली किस्त से पहले हमसे कोई मदद चाहिए क्या।",
        "mr": "नमस्कार {name}, मी तुमचा/तुमची कर्ज अधिकारी बोलतोय/बोलतेय. LOAN {loan} चे हप्ते भरत राहिल्याबद्दल धन्यवाद. व्यवसाय कसा चालला आहे आणि {day} तारखेच्या पुढच्या हप्त्यापूर्वी आमच्याकडून काही मदत हवी आहे का, हे विचारायचे आहे.",
    },
    "update_info": {
        "en": "Hello {name}, this is your loan officer. To keep the record for LOAN {loan} up to date, please share your recent income details, such as a passbook page or sales book. This does not affect your current EMI.",
        "hi": "नमस्ते {name} जी, मैं आपका लोन अधिकारी बोल रहा/रही हूँ। LOAN {loan} का रिकॉर्ड अपडेट रखने के लिए कृपया अपनी हाल की आमदनी की जानकारी दें, जैसे पासबुक का पन्ना या बिक्री की कॉपी। इससे आपकी मौजूदा किस्त पर कोई असर नहीं पड़ेगा।",
        "mr": "नमस्कार {name}, मी तुमचा/तुमची कर्ज अधिकारी बोलतोय/बोलतेय. LOAN {loan} ची नोंद अद्ययावत ठेवण्यासाठी कृपया अलीकडच्या उत्पन्नाची माहिती द्या, जसे पासबुकचे पान किंवा विक्रीची वही. याचा तुमच्या सध्याच्या हप्त्यावर परिणाम होणार नाही.",
    },
}


def inr(value: float) -> str:
    """Indian digit grouping: 1234567 -> 12,34,567."""
    s = str(int(round(value)))
    if len(s) <= 3:
        return s
    head, tail = s[:-3], s[-3:]
    parts = []
    while head:
        parts.insert(0, head[-2:])
        head = head[:-2]
    return ",".join(parts + [tail])


def draft(action: str, language: str, name: str, loan_id: str, emi: float, due_day: int) -> str:
    day = f"{due_day}th" if language == "en" else str(due_day)
    return TEMPLATES[action][language].format(name=name.split()[0], loan=loan_id, emi=inr(emi), day=day)
