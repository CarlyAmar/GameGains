from django.contrib import admin
from .models import BlackJack, UserProfile, Subwallet

# Register your models here.
admin.site.register(BlackJack)
admin.site.register(UserProfile)
admin.site.register(Subwallet)
