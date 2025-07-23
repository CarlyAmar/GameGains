from django.urls import path

from . import views

urlpatterns = [
    path('', views.index),
    path('token', views.token),
    path('blackjack', views.play_blackjack),
    path('blackjack/<int:game_id>', views.blackjack_state),
]
